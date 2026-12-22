import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaymentProvider } from '@common/enums.js';

export class CreateCustomerPaymentDto {
  @ApiProperty({ description: 'Public table code' })
  @Matches(/^TB[23456789A-HJ-NP-Z]{8}$/)
  tableCode: string;

  @ApiProperty({
    description: 'Tracking codes of served orders the customer selected',
    example: ['A1B2C3D4E5F', 'F5E4D3C2B1A'],
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(32, { each: true })
  trackingCodes: string[];

  @ApiProperty({ enum: PaymentProvider })
  @IsEnum(PaymentProvider)
  provider: PaymentProvider;
}
