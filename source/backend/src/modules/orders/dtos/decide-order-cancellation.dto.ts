import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export enum OrderCancellationDecision {
  APPROVE = 'APPROVE',
  REJECT = 'REJECT',
}

export class DecideOrderCancellationDto {
  @ApiProperty({ enum: OrderCancellationDecision })
  @IsEnum(OrderCancellationDecision)
  decision: OrderCancellationDecision;

  @ApiPropertyOptional({ example: 'Đơn đã được thanh toán tại quầy', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}
