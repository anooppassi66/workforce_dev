import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createMockPrisma, MockPrismaService } from '../../../test/prisma-mock';
import { TimesheetsService } from './timesheets.service';

describe('TimesheetsService', () => {
  let service: TimesheetsService;
  let prisma: MockPrismaService;
  let notifications: { create: jest.Mock; notifyByRole: jest.Mock };
  let dir: string;

  const user = { id: 'u1', email: 'e@x.co' };
  const dto = { weekStart: '2025-10-27', hours: '[8,8,8,8,7.5,0,0]' };
  const file = (originalname = 'Week4.pdf') => ({ originalname, size: 3, buffer: Buffer.from('pdf') });
  const storedFiles = () => {
    const folder = path.join(dir, 'uploads', 't', 'timesheets');
    return fs.existsSync(folder) ? fs.readdirSync(folder) : [];
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timesheets-'));
    jest.spyOn(process, 'cwd').mockReturnValue(dir);
    prisma = createMockPrisma();
    prisma.employee.findFirst.mockResolvedValue({ id: 'e1', firstName: 'A', lastName: 'B' });
    prisma.weeklyTimesheet.create.mockResolvedValue({ id: 'w1' });
    notifications = { create: jest.fn(), notifyByRole: jest.fn() };
    service = new TimesheetsService(prisma as any, notifications as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('saves a new week with its total and tells the admins', async () => {
    await service.submit('t', user, dto, { report: file() });
    expect(prisma.weeklyTimesheet.create.mock.calls[0][0].data).toMatchObject({
      tenantId: 't', employeeId: 'e1', totalHours: 39.5, reportName: 'Week4.pdf',
    });
    expect(storedFiles()).toHaveLength(1);
    expect(notifications.notifyByRole).toHaveBeenCalledWith(expect.objectContaining({ minRole: 'ADMIN' }));
  });

  it('still succeeds when the notification fails', async () => {
    notifications.notifyByRole.mockRejectedValue(new Error('down'));
    await expect(service.submit('t', user, dto, { report: file() })).resolves.toMatchObject({ id: 'w1' });
  });

  it.each([
    ['no report', dto, {}],
    ['a disallowed file type', dto, { report: file('run.html') }],
    ['a week not starting on Monday', { ...dto, weekStart: '2025-10-28' }, { report: file() }],
    ['an impossible date', { ...dto, weekStart: '2025-02-31' }, { report: file() }],
    ['a future week', { ...dto, weekStart: '2125-01-01' }, { report: file() }],
    ['more than 24 hours in a day', { ...dto, hours: '[25,0,0,0,0,0,0]' }, { report: file() }],
    ['six days', { ...dto, hours: '[8,8,8,8,8,0]' }, { report: file() }],
    ['no hours', { ...dto, hours: '[0,0,0,0,0,0,0]' }, { report: file() }],
    ['hours that are not JSON', { ...dto, hours: 'eight' }, { report: file() }],
  ])('refuses %s', async (_name, body, files) => {
    await expect(service.submit('t', user, body, files)).rejects.toThrow(BadRequestException);
    expect(storedFiles()).toHaveLength(0);
  });

  it.each(['PENDING', 'APPROVED'])('refuses to replace a week that is %s', async (status) => {
    prisma.weeklyTimesheet.findUnique.mockResolvedValue({ id: 'w1', status });
    await expect(service.submit('t', user, dto, { report: file() })).rejects.toThrow(ConflictException);
  });

  it('resubmits a rejected week, replacing the old file', async () => {
    await service.submit('t', user, dto, { report: file() });
    const reportPath = prisma.weeklyTimesheet.create.mock.calls[0][0].data.reportPath;
    prisma.weeklyTimesheet.findUnique.mockResolvedValue({ id: 'w1', status: 'REJECTED', reportPath });
    prisma.weeklyTimesheet.updateMany.mockResolvedValue({ count: 1 });

    await service.submit('t', user, dto, { report: file('Week4-v2.pdf') });
    expect(prisma.weeklyTimesheet.updateMany.mock.calls[0][0].data).toMatchObject({
      status: 'PENDING', reportName: 'Week4-v2.pdf',
    });
    expect(storedFiles()).toHaveLength(1);
    expect(storedFiles()[0]).not.toBe(path.basename(reportPath));
  });

  it('keeps the old report when only the hours change', async () => {
    prisma.weeklyTimesheet.findUnique.mockResolvedValue({ id: 'w1', status: 'REJECTED', reportPath: 'x' });
    prisma.weeklyTimesheet.updateMany.mockResolvedValue({ count: 1 });
    await service.submit('t', user, dto, {});
    expect(prisma.weeklyTimesheet.updateMany.mock.calls[0][0].data).not.toHaveProperty('reportPath');
  });

  it('removes the new file when saving fails', async () => {
    prisma.weeklyTimesheet.create.mockRejectedValue(new Error('db down'));
    await expect(service.submit('t', user, dto, { report: file() })).rejects.toThrow('db down');
    expect(storedFiles()).toHaveLength(0);
  });

  it('needs a reason to reject, and tells the employee', async () => {
    prisma.weeklyTimesheet.findFirst.mockResolvedValue({ submittedBy: 'u1', weekStart: new Date('2025-10-27') });
    prisma.weeklyTimesheet.updateMany.mockResolvedValue({ count: 1 });
    await expect(service.review('t', 'w1', 'admin', { status: 'REJECTED' })).rejects.toThrow(BadRequestException);
    await service.review('t', 'w1', 'admin', { status: 'REJECTED', comment: 'Add Friday' });
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', message: expect.stringContaining('Add Friday') }),
    );
  });

  it('refuses to review twice', async () => {
    prisma.weeklyTimesheet.findFirst.mockResolvedValue({ submittedBy: 'u1', weekStart: new Date() });
    await expect(service.review('t', 'w1', 'admin', { status: 'APPROVED' })).rejects.toThrow(ConflictException);
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('limits employee downloads to their own timesheets', async () => {
    await expect(service.getFile('t', 'w1', 'report', 'e@x.co')).rejects.toThrow(NotFoundException);
    expect(prisma.weeklyTimesheet.findFirst).toHaveBeenCalledWith({ where: { id: 'w1', tenantId: 't', employeeId: 'e1' } });
  });
});
