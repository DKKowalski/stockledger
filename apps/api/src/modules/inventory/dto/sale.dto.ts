import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class SaleQuoteLineDto {
  @IsUUID() itemId!: string;
  @IsInt() @Min(1) @Max(2147483647) quantity!: number;
  @IsOptional() @IsIn(['base', 'package']) quantityUnit?: 'base' | 'package';
  @IsInt() @Min(0) @Max(2147483647) expectedVersion!: number;
  @IsInt() @Min(0) @Max(2147483647) expectedRetailPriceCents!: number;
}

export class SaleQuoteDto {
  @IsOptional() @IsUUID() locationId?: string;
  // Left out by checkout: the server dates the quote on the company's business day.
  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) movementDate?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => SaleQuoteLineDto)
  lines!: SaleQuoteLineDto[];
}

export class SaleTenderDto {
  @IsIn(['cash','momo','unpaid']) method!: 'cash' | 'momo' | 'unpaid';
  @IsInt() @Min(0) @Max(2147483647) amountReceivedCents!: number;
}

export type DatedSaleQuote = SaleQuoteDto & { movementDate: string };

export class CompleteSaleDto {
  @IsOptional() @IsObject() @ValidateNested() @Type(() => SaleTenderDto)
  tender?: SaleTenderDto;

  @IsUUID() idempotencyKey!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/) @MaxLength(100000)
  quoteToken!: string;
}
