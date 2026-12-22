import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsString, IsNotEmpty, Matches, IsArray, ValidateNested,
  IsInt, Min, IsOptional, MaxLength, ArrayMinSize,
} from 'class-validator';

export class CreateOrderItemDto {
  @ApiProperty({ example: 1, description: 'Menu item ID' })
  @IsInt()
  @IsNotEmpty()
  itemId: number;

  @ApiProperty({ example: 2, description: 'Quantity (must be >= 1)' })
  @IsInt()
  @Min(1, { message: 'Quantity must be at least 1' })
  quantity: number;

  @ApiPropertyOptional({ example: 'Less ice, more sugar', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;
}

export class CreateOrderDto {
  @ApiProperty({ example: 'TB23U6A8QK', description: 'Public table code' })
  @Matches(/^TB[23456789A-HJ-NP-Z]{8}$/)
  @IsNotEmpty()
  tableCode: string;

  @ApiProperty({ type: [CreateOrderItemDto], description: 'List of items to order' })
  @IsArray()
  @ArrayMinSize(1, { message: 'Order must have at least one item' })
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];
}
