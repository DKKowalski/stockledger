import { IsDateString, IsOptional, IsUUID, Matches } from 'class-validator';

export class CashSummaryQueryDto {
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  date?: string;

  @IsOptional()
  @IsUUID()
  locationId?: string;
}
