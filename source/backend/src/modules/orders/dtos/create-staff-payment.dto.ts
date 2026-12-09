import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsUUID,
} from 'class-validator';
import { PaymentProvider } from '@common/enums.js';

export class CreateStaffPaymentDto {
  @ApiProperty({ description: 'UUID of the customer table' })
  @IsUUID()
  tableId: string;

  @ApiProperty({
    description: 'Order IDs selected by the cashier',
    type: [Number],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsInt({ each: true })
  orderIds: number[];

  @ApiProperty({ enum: PaymentProvider })
  @IsEnum(PaymentProvider)
  provider: PaymentProvider;
}
