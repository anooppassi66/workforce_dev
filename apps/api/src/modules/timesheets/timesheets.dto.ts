import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class SubmitTimesheetDto {
  /** Monday of the week, YYYY-MM-DD */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'weekStart must be a date like 2025-10-27' })
  weekStart!: string;

  /** JSON array of 7 numbers, Monday to Sunday (the form is multipart, so it arrives as text) */
  @IsString()
  @MaxLength(200)
  hours!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class ReviewTimesheetDto {
  @IsIn(['APPROVED', 'REJECTED'])
  status!: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  comment?: string;
}

export class ListTimesheetsDto {
  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED'])
  status?: 'PENDING' | 'APPROVED' | 'REJECTED';

  @IsOptional()
  @Matches(/^\d+$/)
  page?: string;
}
