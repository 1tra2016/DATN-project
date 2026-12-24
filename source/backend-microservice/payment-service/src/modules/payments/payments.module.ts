import { TypeOrmModule } from '@nestjs/typeorm';
import { paymentEntities } from './entities/index.js';
import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service.js';
import { PaymentsController, RefundController } from './payments.controller.js';
import { OutboxPublisher } from '../../messaging/outbox.publisher.js';
import { VnpayModule } from 'nestjs-vnpay';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { HashAlgorithm } from 'vnpay';
import { StripePaymentService } from './stripe-payment.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature(paymentEntities),
    VnpayModule.registerAsync({
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (configService: ConfigService) => ({
            tmnCode: configService.getOrThrow<string>('vnpay.tmnCode'),
            secureSecret: configService.getOrThrow<string>('vnpay.secureSecret'),
    
            testMode: true,
    
            hashAlgorithm: HashAlgorithm.SHA512,
    
            enableLog: false,
          }),
        }),

  ],
  controllers: [PaymentsController, RefundController],
  providers: [PaymentsService,StripePaymentService,OutboxPublisher]
})
export class PaymentsModule {}
