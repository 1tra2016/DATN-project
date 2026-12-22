import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { OrderCancellation } from './entities/order-cancellation.entity.js';
import { OrderRepository } from './repositories/order.repository.js';
import { OrdersService } from './orders.service.js';
import { OrderCheckService } from './order-check.service.js';
import { CustomerTableOrdersController, OrdersController } from './orders.controller.js';
import { ORDER_REPO_TOKEN } from '@common/constants.js';
import { TableModule } from '@modules/tables/table.module.js';
import { CatalogClient } from './catalog.client.js';
import { PaymentConsumer } from '../../messaging/payment.consumer.js';
import { ReservationController } from './reservation.controller.js';
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      OrderItem,
      OrderCancellation,
    ]),
    forwardRef(() => TableModule),
  ],
  controllers: [OrdersController, CustomerTableOrdersController, ReservationController],
  providers: [
    CatalogClient,PaymentConsumer,
    {
      provide: ORDER_REPO_TOKEN,
      useClass: OrderRepository,
    },
    
    OrdersService,
    OrderCheckService,
  ],
  exports: [OrderCheckService],
})
export class OrdersModule {}
