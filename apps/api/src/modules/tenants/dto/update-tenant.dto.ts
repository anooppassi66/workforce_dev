import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateTenantDto } from './create-tenant.dto';

export class UpdateTenantDto extends PartialType(
  OmitType(CreateTenantDto, ['adminName', 'adminEmail'] as const),
) {
  @ApiPropertyOptional({ description: 'false signs out all of the company\'s users and blocks sign-in' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
