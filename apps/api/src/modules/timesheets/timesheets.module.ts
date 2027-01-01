import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PortalTimesheetsController, TimesheetsController } from './timesheets.controller';
import { TimesheetsService } from './timesheets.service';

@Module({
  imports: [NotificationsModule],
  controllers: [PortalTimesheetsController, TimesheetsController],
  providers: [TimesheetsService],
})
export class TimesheetsModule {}
