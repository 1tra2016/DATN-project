import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class RefundPaymentDto {
  @ApiProperty({ enum: ['REFUND_PENDING', 'REFUNDED', 'REFUND_FAILED'], example: 'REFUND_PENDING' })
  @IsIn(['REFUND_PENDING', 'REFUNDED', 'REFUND_FAILED'])
  status: 'REFUND_PENDING' | 'REFUND_FAILED' | 'REFUNDED';

  @ApiProperty({ minimum: 0.01, example: 50000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;
}
