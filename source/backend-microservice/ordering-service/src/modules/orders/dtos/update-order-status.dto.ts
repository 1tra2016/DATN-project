import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { OrderStatus } from '@common/enums.js';

const allowedStatuses = [OrderStatus.PREPARING, OrderStatus.SERVED, OrderStatus.CANCEL];

export class UpdateOrderStatusDto {
  @ApiProperty({
    enum: allowedStatuses,
    description: 'Target order status',
  })
  @IsIn(allowedStatuses, { message: 'Status must be PREPARING, SERVED, or CANCEL' })
  status: OrderStatus;

  @ApiPropertyOptional({ example: 'Customer changed their mind', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  cancelReason?: string;
}
