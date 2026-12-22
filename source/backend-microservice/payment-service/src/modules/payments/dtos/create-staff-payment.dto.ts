import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  Min,
} from 'class-validator';
import { PaymentProvider } from '@common/enums.js';

export class CreateStaffPaymentDto {
  @ApiProperty({ description: 'Internal table ID' })
  @IsInt()
  @Min(1)
  tableId: number;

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
