import {
  Controller, Get, Post, Patch, Body, Param, Query, Req, Res, UseGuards, UseInterceptors, UploadedFiles,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiConsumes, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { UserRole } from '@prisma/client';
import { AuthGuard } from '../../common/guards/auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { TimesheetsService } from './timesheets.service';
import { ListTimesheetsDto, ReviewTimesheetDto, SubmitTimesheetDto } from './timesheets.dto';

/** Employee side: only ever touches the signed-in employee's own timesheets. */
@Controller('portal/timesheets')
@ApiTags('Timesheets')
@ApiBearerAuth('bearer')
@UseGuards(AuthGuard, TenantGuard)
export class PortalTimesheetsController {
  constructor(private readonly service: TimesheetsService) {}

  @Get()
  @ApiOperation({ summary: 'My weekly timesheets' })
  findMine(@Req() req: any) {
    return this.service.findMine(req.tenantId, req.user.email);
  }

  @Post()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileFieldsInterceptor(
      [{ name: 'report', maxCount: 1 }, { name: 'timesheet', maxCount: 1 }],
      { limits: { fileSize: 10 * 1024 * 1024 } },
    ),
  )
  @ApiOperation({ summary: 'Submit a week, or resubmit it after a rejection' })
  submit(@Req() req: any, @UploadedFiles() files: any, @Body() dto: SubmitTimesheetDto) {
    return this.service.submit(req.tenantId, req.user, dto, {
      report: files?.report?.[0],
      timesheet: files?.timesheet?.[0],
    });
  }

  @Get(':id/files/:kind')
  @ApiOperation({ summary: 'Download a file from my own timesheet' })
  async download(@Req() req: any, @Param('id') id: string, @Param('kind') kind: string, @Res() res: Response) {
    const file = await this.service.getFile(req.tenantId, id, kind, req.user.email);
    res.download(file.path, file.name);
  }
}

/** Admin side: review everyone's timesheets. */
@Controller('timesheets')
@ApiTags('Timesheets')
@ApiBearerAuth('bearer')
@UseGuards(AuthGuard, TenantGuard, RbacGuard)
@Roles(UserRole.ADMIN)
export class TimesheetsController {
  constructor(private readonly service: TimesheetsService) {}

  @Get()
  @ApiOperation({ summary: 'List weekly timesheets' })
  findAll(@Req() req: any, @Query() query: ListTimesheetsDto) {
    return this.service.findAll(req.tenantId, query.status, Number(query.page) || 1);
  }

  @Patch(':id/review')
  @ApiOperation({ summary: 'Approve or reject a weekly timesheet' })
  review(@Req() req: any, @Param('id') id: string, @Body() dto: ReviewTimesheetDto) {
    return this.service.review(req.tenantId, id, req.user.id, dto);
  }

  @Get(':id/files/:kind')
  @ApiOperation({ summary: 'Download a timesheet file' })
  async download(@Req() req: any, @Param('id') id: string, @Param('kind') kind: string, @Res() res: Response) {
    const file = await this.service.getFile(req.tenantId, id, kind);
    res.download(file.path, file.name);
  }
}
