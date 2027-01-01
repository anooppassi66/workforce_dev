import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../prisma';
import { NotificationsService } from '../notifications/notifications.service';
import { ReviewTimesheetDto, SubmitTimesheetDto } from './timesheets.dto';

interface UploadedFile {
  originalname: string;
  size: number;
  buffer: Buffer;
}

const ALLOWED_EXTS = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.png', '.jpg', '.jpeg'];
const PAGE_SIZE = 20;

// The first time zone to reach Monday is UTC+14, so its employees can already submit then.
const EARLIEST_TIMEZONE_MS = 14 * 60 * 60 * 1000;

@Injectable()
export class TimesheetsService {
  private readonly logger = new Logger(TimesheetsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── Employee ──

  async findMine(tenantId: string, email: string) {
    const employee = await this.getEmployee(tenantId, email);
    const timesheets = await this.prisma.weeklyTimesheet.findMany({
      where: { tenantId, employeeId: employee.id },
      orderBy: { weekStart: 'desc' },
    });
    return timesheets.map(withoutPaths);
  }

  async submit(
    tenantId: string,
    user: { id: string; email: string },
    dto: SubmitTimesheetDto,
    files: { report?: UploadedFile; timesheet?: UploadedFile },
  ) {
    const employee = await this.getEmployee(tenantId, user.email);
    const weekStart = parseWeekStart(dto.weekStart);
    const hours = parseHours(dto.hours);

    const existing = await this.prisma.weeklyTimesheet.findUnique({
      where: { employeeId_weekStart: { employeeId: employee.id, weekStart } },
    });
    if (existing && existing.status !== 'REJECTED') {
      throw new ConflictException(
        existing.status === 'APPROVED'
          ? 'This week is already approved.'
          : 'This week is already submitted and waiting for review.',
      );
    }
    if (!files.report && !existing) throw new BadRequestException('Please attach your status report.');
    assertAllowed(files.report);
    assertAllowed(files.timesheet);

    const saved: string[] = [];
    const save = (file: UploadedFile) => {
      const relative = this.saveFile(tenantId, file);
      saved.push(relative);
      return relative;
    };

    let id: string;
    try {
      const data = {
        submittedBy: user.id,
        hours,
        totalHours: hours.reduce((sum, h) => sum + h, 0),
        notes: dto.notes?.trim() || null,
        ...(files.timesheet && { timesheetName: fileName(files.timesheet), timesheetPath: save(files.timesheet) }),
      };
      const report = files.report && { reportName: fileName(files.report), reportPath: save(files.report) };

      if (existing) {
        id = existing.id;
        // The last review comment stays, so the admin can see what was asked for.
        const { count } = await this.prisma.weeklyTimesheet.updateMany({
          where: { id, status: 'REJECTED' },
          data: { ...data, ...report, status: 'PENDING', submittedAt: new Date(), reviewedBy: null, reviewedAt: null },
        });
        if (count === 0) throw new ConflictException('This week was already resubmitted.');
      } else {
        const created = await this.prisma.weeklyTimesheet.create({
          data: { ...data, ...report!, tenantId, employeeId: employee.id, weekStart },
        });
        id = created.id;
      }
    } catch (err) {
      saved.forEach((file) => this.removeFile(file));
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('This week is already submitted.');
      }
      throw err;
    }

    // Replaced files are no longer referenced by anything
    if (existing && files.report) this.removeFile(existing.reportPath);
    if (existing?.timesheetPath && files.timesheet) this.removeFile(existing.timesheetPath);

    await this.notify(() =>
      this.notifications.notifyByRole({
        tenantId,
        minRole: 'ADMIN',
        type: 'SYSTEM',
        title: existing ? 'Timesheet resubmitted' : 'Timesheet submitted',
        message: `${employee.firstName} ${employee.lastName}, week of ${formatDate(weekStart)}`,
        linkUrl: '/timesheets',
        excludeUserId: user.id,
      }),
    );
    return { id, status: 'PENDING' };
  }

  // ── Admin ──

  async findAll(tenantId: string, status: 'PENDING' | 'APPROVED' | 'REJECTED' | undefined, page: number) {
    const where = { tenantId, ...(status && { status }) };
    const [data, total] = await Promise.all([
      this.prisma.weeklyTimesheet.findMany({
        where,
        include: { employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
        orderBy: [{ weekStart: 'desc' }, { submittedAt: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.weeklyTimesheet.count({ where }),
    ]);
    return { data: data.map(withoutPaths), meta: { total, page, totalPages: Math.ceil(total / PAGE_SIZE) } };
  }

  async review(tenantId: string, id: string, reviewerId: string, dto: ReviewTimesheetDto) {
    const comment = dto.comment?.trim() || null;
    if (dto.status === 'REJECTED' && !comment) {
      throw new BadRequestException('Please say what needs to be corrected.');
    }

    const timesheet = await this.prisma.weeklyTimesheet.findFirst({ where: { id, tenantId } });
    if (!timesheet) throw new NotFoundException('Timesheet not found');

    const { count } = await this.prisma.weeklyTimesheet.updateMany({
      where: { id, tenantId, status: 'PENDING' },
      data: { status: dto.status, reviewComment: comment, reviewedBy: reviewerId, reviewedAt: new Date() },
    });
    if (count === 0) throw new ConflictException('This timesheet has already been reviewed.');

    const week = formatDate(timesheet.weekStart);
    await this.notify(() =>
      this.notifications.create({
        tenantId,
        userId: timesheet.submittedBy,
        type: 'SYSTEM',
        title: dto.status === 'APPROVED' ? 'Timesheet approved' : 'Timesheet rejected',
        message:
          dto.status === 'APPROVED'
            ? `Your timesheet for the week of ${week} was approved.`
            : `Your timesheet for the week of ${week} needs changes: ${comment}`,
        linkUrl: '/portal/timesheets',
      }),
    );
    return { id, status: dto.status };
  }

  // ── Files ──

  /** Pass ownerEmail to limit the lookup to that employee's own timesheets. */
  async getFile(tenantId: string, id: string, kind: string, ownerEmail?: string) {
    const employeeId = ownerEmail ? (await this.getEmployee(tenantId, ownerEmail)).id : undefined;
    const timesheet = await this.prisma.weeklyTimesheet.findFirst({
      where: { id, tenantId, ...(employeeId && { employeeId }) },
    });
    const [name, relative] =
      kind === 'report'
        ? [timesheet?.reportName, timesheet?.reportPath]
        : kind === 'timesheet'
          ? [timesheet?.timesheetName, timesheet?.timesheetPath]
          : [];
    if (!name || !relative) throw new NotFoundException('File not found');

    const fullPath = path.join(uploadsRoot(), relative);
    if (!fs.existsSync(fullPath)) throw new NotFoundException('File not found on disk');
    return { path: fullPath, name };
  }

  private saveFile(tenantId: string, file: UploadedFile): string {
    // main.ts blocks direct access to any "timesheets" folder under /uploads
    const relative = path.join(tenantId, 'timesheets', `${randomUUID()}${extension(file)}`);
    const fullPath = path.join(uploadsRoot(), relative);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, file.buffer);
    return relative;
  }

  private removeFile(relative: string) {
    try {
      fs.rmSync(path.join(uploadsRoot(), relative), { force: true });
    } catch (err) {
      this.logger.warn(`Could not remove ${relative}: ${err}`);
    }
  }

  /** The timesheet is already saved by now, so a failed notification must not fail the request. */
  private async notify(send: () => Promise<unknown>) {
    try {
      await send();
    } catch (err) {
      this.logger.error(`Timesheet notification failed: ${err}`);
    }
  }

  private async getEmployee(tenantId: string, email: string) {
    const employee = await this.prisma.employee.findFirst({ where: { tenantId, email, deletedAt: null } });
    if (!employee) throw new NotFoundException('No employee profile is linked to your login.');
    return employee;
  }
}

const uploadsRoot = () => path.join(process.cwd(), 'uploads');

/** File locations on the server stay on the server. */
function withoutPaths<T extends { reportPath: string; timesheetPath: string | null }>(timesheet: T) {
  const { reportPath: _report, timesheetPath: _timesheet, ...rest } = timesheet;
  return rest;
}

const extension = (file: UploadedFile) => path.extname(file.originalname).toLowerCase();

/** Multer reads file names as latin1; browsers send UTF-8. */
const fileName = (file: UploadedFile) => Buffer.from(file.originalname, 'latin1').toString('utf8');

const formatDate = (date: Date) =>
  date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function assertAllowed(file?: UploadedFile) {
  if (!file) return;
  if (!ALLOWED_EXTS.includes(extension(file))) {
    throw new BadRequestException(`File type not allowed. Accepted: ${ALLOWED_EXTS.join(', ')}`);
  }
  if (file.size === 0) throw new BadRequestException('The attached file is empty.');
}

function parseWeekStart(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || date.getUTCDay() !== 1) {
    throw new BadRequestException('The week must start on a Monday.');
  }
  if (date.getTime() > Date.now() + EARLIEST_TIMEZONE_MS) {
    throw new BadRequestException('You cannot submit a week that has not started.');
  }
  return date;
}

function parseHours(value: string): number[] {
  let hours: unknown;
  try {
    hours = JSON.parse(value);
  } catch {
    hours = null;
  }
  const valid =
    Array.isArray(hours) &&
    hours.length === 7 &&
    hours.every((h) => typeof h === 'number' && h >= 0 && h <= 24 && Number.isInteger(h * 4));
  if (!valid) throw new BadRequestException('Enter 0 to 24 hours for each day, in quarter-hour steps.');
  if ((hours as number[]).every((h) => h === 0)) {
    throw new BadRequestException('Enter the hours you worked this week.');
  }
  return hours as number[];
}
