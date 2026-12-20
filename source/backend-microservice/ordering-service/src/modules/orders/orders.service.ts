import { Injectable, Inject, BadRequestException, NotFoundException, Logger, InternalServerErrorException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { generateTrackingCode } from '@common/utils/tracking-code.util.js';
import { ORDER_REPO_TOKEN, REALTIME_SERVICE_TOKEN } from '@common/constants.js';
import {
  OrderCancellationStatus,
  OrderStatus,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  TableStatus,
} from '@common/enums.js';
import { ErrorCode } from '@common/error-codes.js';
import type { IOrderRepository, OrderQueryOptions } from './repositories/order.repository.interface.js';
import type { IRealtimeService } from '@modules/realtime/realtime.service.interface.js';
import { TableService } from '@modules/tables/table.service.js';
import { CatalogClient } from './catalog.client.js';
import { CreateOrderDto } from './dtos/create-order.dto.js';
import { UpdateOrderStatusDto } from './dtos/update-order-status.dto.js';
import { CheckoutTableDto } from './dtos/checkout-table.dto.js';
import { CheckoutOrdersDto } from './dtos/checkout-orders.dto.js';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { PaginationDto } from '@common/dtos/pagination.dto.js';
import { Table } from '@modules/tables/table.entity.js';
import { VnpayService } from 'nestjs-vnpay';
import { ConfigService } from '@nestjs/config';
import { VnpayIpnResponse, VnpayReturn } from './dtos/vnpay-ipn-response.js';
import { CreateCustomerPaymentDto } from './dtos/create-customer-payment.dto.js';
import { PaymentTransaction } from './entities/payment-transaction.entity.js';
import { OrderCancellation } from './entities/order-cancellation.entity.js';
import { CreateOrderCancellationDto } from './dtos/create-order-cancellation.dto.js';
import {
  DecideOrderCancellationDto,
  OrderCancellationDecision,
} from './dtos/decide-order-cancellation.dto.js';
import { StripePaymentService } from './stripe-payment.service.js';
import type Stripe from 'stripe';
import type { CreateStaffPaymentDto } from './dtos/create-staff-payment.dto.js';
import { dateFormat, getDateInGMT7 } from 'vnpay';

const STATE_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.NEW]: [OrderStatus.PREPARING, OrderStatus.CANCEL],
  [OrderStatus.PREPARING]: [OrderStatus.SERVED, OrderStatus.CANCEL],
  [OrderStatus.SERVED]: [OrderStatus.PAID, OrderStatus.CANCEL],
  [OrderStatus.PAID]: [],
  [OrderStatus.CANCEL]: [],
};

const PAYMENT_TRANSACTION_ID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface OrderCancellationActor {
  id: number;
  fullName: string;
}

export interface OrderCancellationPayload {
  id: number;
  orderId: number;
  trackingCode?: string;
  tableName?: string;
  status: OrderCancellationStatus;
  reason: string;
  requestedByUserId: number;
  requestedByName: string;
  decidedByUserId: number | null;
  decidedByName: string | null;
  decisionReason: string | null;
  requestedAt: Date;
  decidedAt: Date | null;
}

export interface OrderCancellationDetails {
  reason: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
}

export type OrderDetail = Order & {
  cancellationDetails: OrderCancellationDetails | null;
};

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @Inject(ORDER_REPO_TOKEN)
    private readonly orderRepository: IOrderRepository,

    private readonly tableService: TableService,
    private readonly itemsService: CatalogClient,

    @Inject(REALTIME_SERVICE_TOKEN)
    private readonly realtimeService: IRealtimeService,

    private readonly dataSource: DataSource,

    private readonly vnpayService: VnpayService,
    private readonly configService: ConfigService,
    private readonly stripePaymentService: StripePaymentService,

    @InjectRepository(OrderCancellation)
    private readonly orderCancellationRepository: Repository<OrderCancellation>,
  ) {}

  //  PUBLIC CUSTOMER ENDPOINTS

  async createOrder(dto: CreateOrderDto): Promise<Order> {
    // 1. Validate table
    const table = await this.tableService.findById(dto.tableId);
    if (table.status === TableStatus.CLOSED) {
      throw new BadRequestException({
        message: 'Table is currently closed',
        errorCode: ErrorCode.TABLE_CLOSED,
      });
    }

    // 2. Validate items and snapshot prices
    const orderItems: OrderItem[] = [];
    let totalAmount = 0;

    const itemIds = [...new Set(dto.items.map((i) => i.itemId))];
    const items = await this.itemsService.findByIds(itemIds);
    const itemsMap = new Map(items.map((item) => [item.id, item]));

    for (const orderItemDto of dto.items) {
      const item = itemsMap.get(orderItemDto.itemId);
      if (!item) {
        throw new NotFoundException({
          message: `Item with ID ${orderItemDto.itemId} not found`,
          errorCode: ErrorCode.ITEM_NOT_FOUND,
        });
      }

      // Check soft-delete
      if (item.deletedAt !== null) {
        throw new BadRequestException({
          message: `Item "${item.name}" has been removed from the menu.`,
          errorCode: ErrorCode.ITEM_NOT_FOUND,
        });
      }

      // Check stock availability
      if (!item.isRemain) {
        throw new BadRequestException({
          message: `Item "${item.name}" is out of stock. Please remove it from your cart.`,
          errorCode: ErrorCode.ITEM_OUT_OF_STOCK,
        });
      }

      const oi = new OrderItem();
      oi.itemId = item.id;
      oi.item = item;
      oi.quantity = orderItemDto.quantity;
      oi.priceAtOrder = item.price;
      oi.note = orderItemDto.note ?? null;

      totalAmount += Number(item.price) * orderItemDto.quantity;
      orderItems.push(oi);
    }

    // 3. Build the order entity
    const order = new Order();
    order.tableId = table.id;
    order.trackingCode = generateTrackingCode();
    order.status = OrderStatus.NEW;
    order.totalAmount = totalAmount;
    order.orderItems = orderItems;

    // 4. Save in a transaction
    let tableStatusChanged = false;
    const savedOrder = await this.dataSource.transaction(async (manager) => {
      const saved = await manager.save(Order, order);

      // 5. Mark table as occupied if it was previously free
      if (table.status === TableStatus.AVAILABLE) {
        table.status = TableStatus.OCCUPIED;
        await manager.save(table);
        tableStatusChanged = true;
      }

      return saved;
    });

    // 5.1 Emit table status change if changed
    if (tableStatusChanged) {
      this.realtimeService.emit('table:status-changed', {
        tableId: table.id,
        status: TableStatus.OCCUPIED,
      });
    }

    // 6. Emit realtime event to staff
    this.realtimeService.emit('order:new', {
      orderId: savedOrder.id,
      tableId: savedOrder.tableId,
      totalAmount: savedOrder.totalAmount,
      status: savedOrder.status,
    });

    this.logger.log(`Order #${savedOrder.id} created for table ${table.name} (tracking: ${savedOrder.trackingCode})`);

    return savedOrder;
  }

  /**
   * Track an order by its public tracking code (customer-facing).
   */
  async trackOrder(trackingCode: string): Promise<Order> {
    const order = await this.orderRepository.findByTrackingCode(trackingCode);
    if (!order) {
      throw new NotFoundException({
        message: 'Order not found',
        errorCode: ErrorCode.ORDER_NOT_FOUND,
      });
    }
    return order;
  }

  async findCustomerActiveOrdersByTableId(tableId: string): Promise<Order[]> {
    const table = await this.tableService.findById(tableId);
    if (table.status !== TableStatus.OCCUPIED) {
      return [];
    }

    return this.orderRepository.findActiveOrdersWithItemsByTableId(tableId);
  }

  //  PROTECTED ADMIN / STAFF ENDPOINTS

  async findAll(query: OrderQueryOptions): Promise<PaginationDto<Order>> {
    const [orders, total] = await this.orderRepository.findPaginated(query);

    const pagination = new PaginationDto<Order>();
    pagination.items = orders;
    pagination.page = query.page;
    pagination.limit = query.limit;
    pagination.total = total;
    pagination.totalPages = Math.ceil(total / query.limit);

    return pagination;
  }

  async findById(id: number): Promise<Order> {
    const order = await this.orderRepository.findById(id);
    if (!order) {
      throw new NotFoundException({
        message: 'Order not found',
        errorCode: ErrorCode.ORDER_NOT_FOUND,
      });
    }
    return order;
  }

  async findOrderDetailById(id: number): Promise<OrderDetail> {
    const order = await this.findById(id);
    if (order.status !== OrderStatus.CANCEL) {
      return { ...order, cancellationDetails: null };
    }

    const cancellations = await this.orderCancellationRepository.find({
      where: {
        orderId: order.id,
        status: In([
          OrderCancellationStatus.APPROVED,
          OrderCancellationStatus.DIRECT,
        ]),
      },
      order: { decidedAt: 'DESC', requestedAt: 'DESC', id: 'DESC' },
    });
    const cancellation =
      cancellations.find(
        (entry) => entry.status === OrderCancellationStatus.DIRECT,
      ) ?? cancellations[0];

    return {
      ...order,
      cancellationDetails: {
        reason:
          cancellation?.reason?.trim() ||
          order.cancelReason?.trim() ||
          null,
        requestedByName: cancellation?.requestedByName?.trim() || null,
        decidedByName: cancellation?.decidedByName?.trim() || null,
      },
    };
  }

  async updateStatus(
    id: number,
    dto: UpdateOrderStatusDto,
    actor?: OrderCancellationActor,
  ): Promise<Order> {
    if (dto.status === OrderStatus.CANCEL) {
      if (!actor) {
        throw new BadRequestException({
          message: 'Authenticated staff information is required to cancel an order',
          errorCode: ErrorCode.VALIDATION_ERROR,
        });
      }
      return this.cancelOrderDirectly(id, dto.cancelReason ?? '', actor);
    }

    const order = await this.findById(id);

    // Validate state transition
    const allowedNextStatuses = STATE_TRANSITIONS[order.status];
    if (!allowedNextStatuses.includes(dto.status)) {
      throw new BadRequestException({
        message: `Cannot transition from ${order.status} to ${dto.status}`,
        errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
      });
    }

    // Handle PAID-specific logic
    let paymentMethod: PaymentMethod | undefined;
    if (dto.status === OrderStatus.PAID) {
      if (!dto.paymentMethod) {
        throw new BadRequestException({
          message: 'Payment method is required',
          errorCode: ErrorCode.VALIDATION_ERROR,
        });
      }
      paymentMethod = dto.paymentMethod;
    }

    if (dto.status !== OrderStatus.PAID) {
      order.status = dto.status;
    }

    // Save order and optionally free the table
    const savedOrder = await this.dataSource.transaction(async (manager) => {
      let orderToSave = order;
      if (dto.status === OrderStatus.PAID) {
        const lockedOrder = await manager.findOne(Order, {
          where: { id: order.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!lockedOrder) {
          throw new NotFoundException({
            message: 'Order not found',
            errorCode: ErrorCode.ORDER_NOT_FOUND,
          });
        }
        if (!STATE_TRANSITIONS[lockedOrder.status].includes(OrderStatus.PAID)) {
          throw new BadRequestException({
            message: `Cannot transition from ${lockedOrder.status} to ${OrderStatus.PAID}`,
            errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
          });
        }
        await this.assertNoPendingCustomerPayment(manager, [lockedOrder.id]);
        await this.assertNoPendingOrderCancellation(manager, [lockedOrder.id]);
        if (!paymentMethod) {
          throw new BadRequestException({
            message: 'Payment method is required',
            errorCode: ErrorCode.VALIDATION_ERROR,
          });
        }
        lockedOrder.status = OrderStatus.PAID;
        lockedOrder.paymentMethod = paymentMethod;
        lockedOrder.paidAt = new Date();
        orderToSave = lockedOrder;
      }
      const saved = await manager.save(Order, orderToSave);

      // After PAID or CANCEL, check if all orders for this table are now terminal
      if (dto.status === OrderStatus.PAID) {
        await this.freeTableIfAllPaid(saved.tableId, manager);
      }

      return saved;
    });

    // Emit status change to the order's tracking room + staff broadcast
    const payload = {
      trackingCode: savedOrder.trackingCode,
      orderId: savedOrder.id,
      status: savedOrder.status,
    };
    this.realtimeService.emitToRoom(`order:track:${savedOrder.trackingCode}`, 'order:status-changed', payload);
    this.realtimeService.emit('order:status-changed', payload);

    this.logger.log(`Order #${savedOrder.id} status → ${savedOrder.status}`);

    return savedOrder;
  }

  async listPendingOrderCancellations(): Promise<OrderCancellationPayload[]> {
    const requests = await this.orderCancellationRepository.find({
      where: {
        status: OrderCancellationStatus.PENDING,
        order: { status: In([OrderStatus.NEW, OrderStatus.PREPARING, OrderStatus.SERVED]) },
      },
      relations: { order: { table: true } },
      order: { requestedAt: 'ASC' },
    });
    return requests.map((request) => this.toOrderCancellationPayload(request));
  }

  async createOrderCancellationRequest(
    orderId: number,
    dto: CreateOrderCancellationDto,
    actor: OrderCancellationActor,
  ): Promise<OrderCancellation> {
    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new BadRequestException({
        message: 'Cancellation reason must contain at least 3 non-whitespace characters',
        errorCode: ErrorCode.VALIDATION_ERROR,
      });
    }

    const request = await this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) {
        throw new NotFoundException({
          message: 'Order not found',
          errorCode: ErrorCode.ORDER_NOT_FOUND,
        });
      }
      this.assertOrderCanBeCancelled(order);
      await this.assertNoPendingCustomerPayment(manager, [order.id]);

      const existingRequest = await manager.findOne(OrderCancellation, {
        where: { orderId, status: OrderCancellationStatus.PENDING },
      });
      if (existingRequest) {
        throw new ConflictException({
          message: 'A cancellation request is already pending for this order',
          errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
        });
      }

      const cancellation = manager.create(OrderCancellation, {
        orderId,
        order,
        status: OrderCancellationStatus.PENDING,
        reason,
        requestedByUserId: actor.id,
        requestedByName: actor.fullName,
        decidedByUserId: null,
        decidedByName: null,
        decisionReason: null,
        decidedAt: null,
      });
      return manager.save(OrderCancellation, cancellation);
    });

    const payload = this.toOrderCancellationPayload(request);
    this.realtimeService.emit('order:cancellation-requested', payload);
    return request;
  }

  async decideOrderCancellationRequest(
    orderId: number,
    requestId: number,
    dto: DecideOrderCancellationDto,
    actor: OrderCancellationActor,
  ): Promise<OrderCancellation> {
    const decisionReason = dto.reason?.trim() || null;
    if (dto.decision === OrderCancellationDecision.REJECT && !decisionReason) {
      throw new BadRequestException({
        message: 'A reason is required when rejecting a cancellation request',
        errorCode: ErrorCode.VALIDATION_ERROR,
      });
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const cancellation = await manager.findOne(OrderCancellation, {
        where: {
          id: requestId,
          orderId,
          status: OrderCancellationStatus.PENDING,
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (!cancellation) {
        throw new NotFoundException({
          message: 'Pending cancellation request not found',
          errorCode: ErrorCode.ORDER_NOT_FOUND,
        });
      }
      const order = await manager.findOne(Order, {
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) {
        throw new NotFoundException({
          message: 'Order not found',
          errorCode: ErrorCode.ORDER_NOT_FOUND,
        });
      }
      this.assertOrderCanBeCancelled(order);
      const previousStatus = order.status;

      cancellation.status =
        dto.decision === OrderCancellationDecision.APPROVE
          ? OrderCancellationStatus.APPROVED
          : OrderCancellationStatus.REJECTED;
      cancellation.decidedByUserId = actor.id;
      cancellation.decidedByName = actor.fullName;
      cancellation.decisionReason = decisionReason;
      cancellation.decidedAt = new Date();
      await manager.save(OrderCancellation, cancellation);

      if (dto.decision === OrderCancellationDecision.APPROVE) {
        await this.assertNoPendingCustomerPayment(manager, [order.id]);
        order.status = OrderStatus.CANCEL;
        order.cancelReason = cancellation.reason;
        await manager.save(Order, order);
        await this.freeTableIfAllPaid(order.tableId, manager);
      }

      return { cancellation, order, previousStatus };
    });

    if (dto.decision === OrderCancellationDecision.APPROVE) {
      this.emitOrderStatusChanged(result.order);
      this.emitOrderCancelled(
        result.order,
        result.cancellation.reason,
        result.cancellation.decidedByName,
        'REQUEST_APPROVED',
        result.previousStatus,
      );
    }
    this.realtimeService.emit(
      'order:cancellation-resolved',
      this.toOrderCancellationPayload(result.cancellation),
    );
    return result.cancellation;
  }

  private async cancelOrderDirectly(
    orderId: number,
    reason: string,
    actor: OrderCancellationActor,
  ): Promise<Order> {
    const normalizedReason = reason.trim();
    if (normalizedReason.length < 3) {
      throw new BadRequestException({
        message: 'Cancellation reason must contain at least 3 non-whitespace characters',
        errorCode: ErrorCode.VALIDATION_ERROR,
      });
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) {
        throw new NotFoundException({
          message: 'Order not found',
          errorCode: ErrorCode.ORDER_NOT_FOUND,
        });
      }
      this.assertOrderCanBeCancelled(order);
      const previousStatus = order.status;
      await this.assertNoPendingCustomerPayment(manager, [order.id]);

      const pendingRequest = await manager.findOne(OrderCancellation, {
        where: {
          orderId,
          status: OrderCancellationStatus.PENDING,
        },
        lock: { mode: 'pessimistic_write' },
      });

      const cancellation = new OrderCancellation();
      cancellation.orderId = order.id;
      cancellation.order = order;
      cancellation.status = OrderCancellationStatus.DIRECT;
      cancellation.reason = normalizedReason;
      cancellation.requestedByUserId = actor.id;
      cancellation.requestedByName = actor.fullName;
      cancellation.decidedByUserId = actor.id;
      cancellation.decidedByName = actor.fullName;
      cancellation.decisionReason = null;
      cancellation.decidedAt = new Date();
      await manager.save(OrderCancellation, cancellation);

      if (pendingRequest) {
        pendingRequest.status = OrderCancellationStatus.APPROVED;
        pendingRequest.decidedByUserId = actor.id;
        pendingRequest.decidedByName = actor.fullName;
        pendingRequest.decisionReason = 'Đơn đã được thu ngân hủy trực tiếp.';
        pendingRequest.decidedAt = new Date();
        await manager.save(OrderCancellation, pendingRequest);
      }

      order.status = OrderStatus.CANCEL;
      order.cancelReason = normalizedReason;
      await manager.save(Order, order);
      await this.freeTableIfAllPaid(order.tableId, manager);
      return { order, pendingRequest, cancellation, previousStatus };
    });

    this.emitOrderStatusChanged(result.order);
    this.emitOrderCancelled(
      result.order,
      result.cancellation.reason,
      result.cancellation.decidedByName,
      'DIRECT',
      result.previousStatus,
    );
    if (result.pendingRequest) {
      this.realtimeService.emit(
        'order:cancellation-resolved',
        this.toOrderCancellationPayload(result.pendingRequest),
      );
    }
    return result.order;
  }

  private assertOrderCanBeCancelled(order: Order): void {
    if (order.status === OrderStatus.PAID) {
      throw new BadRequestException({
        message: 'A paid order cannot be cancelled',
        errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
      });
    }
    if (
      order.status === OrderStatus.CANCEL ||
      ![OrderStatus.NEW, OrderStatus.PREPARING, OrderStatus.SERVED].includes(order.status)
    ) {
      throw new BadRequestException({
        message: `Order in ${order.status} status cannot be cancelled`,
        errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
      });
    }
  }

  private emitOrderStatusChanged(order: Order): void {
    const payload = {
      trackingCode: order.trackingCode,
      orderId: order.id,
      status: order.status,
    };
    this.realtimeService.emitToRoom(
      `order:track:${order.trackingCode}`,
      'order:status-changed',
      payload,
    );
    this.realtimeService.emit('order:status-changed', payload);
  }

  private emitOrderCancelled(
    order: Order,
    reason: string,
    cancelledByName: string | null,
    cancellationMode: 'DIRECT' | 'REQUEST_APPROVED',
    previousStatus: OrderStatus,
  ): void {
    this.realtimeService.emit('order:cancelled', {
      orderId: order.id,
      trackingCode: order.trackingCode,
      reason,
      cancelledByName,
      cancellationMode,
      previousStatus,
    });
  }

  private toOrderCancellationPayload(
    cancellation: OrderCancellation,
  ): OrderCancellationPayload {
    return {
      id: cancellation.id,
      orderId: cancellation.orderId,
      trackingCode: cancellation.order?.trackingCode,
      tableName: cancellation.order?.table?.name,
      status: cancellation.status,
      reason: cancellation.reason,
      requestedByUserId: cancellation.requestedByUserId,
      requestedByName: cancellation.requestedByName,
      decidedByUserId: cancellation.decidedByUserId,
      decidedByName: cancellation.decidedByName,
      decisionReason: cancellation.decisionReason,
      requestedAt: cancellation.requestedAt,
      decidedAt: cancellation.decidedAt,
    };
  }

  /**
   * Bulk checkout: mark all active orders for a table as PAID in one transaction.
   */
  async checkoutTable(tableId: string, dto: CheckoutTableDto): Promise<Order[]> {
    // Validate table exists
    await this.tableService.findById(tableId);

    const activeOrders = await this.orderRepository.findActiveOrdersByTableId(tableId);

    if (activeOrders.length === 0) {
      throw new BadRequestException({
        message: 'No active orders found for this table',
        errorCode: ErrorCode.ORDER_NOT_FOUND,
      });
    }

    const now = new Date();
    const paidOrders = await this.dataSource.transaction(async (manager) => {
      const orderIds = activeOrders.map((order) => order.id);
      const lockedOrders = await manager.find(Order, {
        where: {
          id: In(orderIds),
          tableId,
          status: In([OrderStatus.NEW, OrderStatus.PREPARING, OrderStatus.SERVED]),
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (lockedOrders.length !== orderIds.length) {
        throw new ConflictException({
          message: 'One or more orders have already changed state',
          errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
        });
      }
      await this.assertNoPendingCustomerPayment(
        manager,
        orderIds,
      );
      await this.assertNoPendingOrderCancellation(manager, orderIds);
      for (const order of lockedOrders) {
        order.status = OrderStatus.PAID;
        order.paymentMethod = dto.paymentMethod;
        order.paidAt = now;
      }

      const saved = await manager.save(Order, lockedOrders);

      // Free the table since all orders are now paid
      await this.freeTableIfAllPaid(tableId, manager);

      return saved;
    });

    // Emit status change for each order
    for (const order of paidOrders) {
      const payload = {
        trackingCode: order.trackingCode,
        orderId: order.id,
        status: order.status,
      };
      this.realtimeService.emitToRoom(`order:track:${order.trackingCode}`, 'order:status-changed', payload);
      this.realtimeService.emit('order:status-changed', payload);
    }

    this.logger.log(`Bulk checkout: ${paidOrders.length} orders paid for table ${tableId}`);

    return paidOrders;
  }

  async checkoutOrders(dto: CheckoutOrdersDto): Promise<Order[]> {
    const { tableId, orderIds, paymentMethod } = dto;

    // Validate table exists
    await this.tableService.findById(tableId);

    // Fetch matching orders
    const orders = await this.orderRepository.findWithOptions({
      where: {
        id: In(orderIds),
      },
    });

    // Validate all requested orders were found
    if (orders.length !== orderIds.length) {
      throw new NotFoundException({
        message: 'One or more orders not found',
        errorCode: ErrorCode.ORDER_NOT_FOUND,
      });
    }

    // Validate orders belong to the specified table
    const invalidTableOrder = orders.find((o) => o.tableId !== tableId);
    if (invalidTableOrder) {
      throw new BadRequestException({
        message: `Order #${invalidTableOrder.id} does not belong to table ${tableId}`,
        errorCode: ErrorCode.VALIDATION_ERROR,
      });
    }

    // Validate all orders are currently active (not PAID or CANCEL)
    const nonActiveOrders = orders.filter((o) => o.status === OrderStatus.PAID || o.status === OrderStatus.CANCEL);
    if (nonActiveOrders.length > 0) {
      const nonActiveIds = nonActiveOrders.map((o) => o.id).join(', ');
      throw new BadRequestException({
        message: `Order(s) with ID(s) ${nonActiveIds} are already paid or cancelled`,
        errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
      });
    }

    const now = new Date();
    const paidOrders = await this.dataSource.transaction(async (manager) => {
      const lockedOrders = await manager.find(Order, {
        where: {
          id: In(orderIds),
          tableId,
          status: In([OrderStatus.NEW, OrderStatus.PREPARING, OrderStatus.SERVED]),
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (lockedOrders.length !== orderIds.length) {
        throw new ConflictException({
          message: 'One or more orders have already changed state',
          errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
        });
      }
      await this.assertNoPendingCustomerPayment(
        manager,
        orders.map((order) => order.id),
      );
      await this.assertNoPendingOrderCancellation(manager, orderIds);
      for (const order of lockedOrders) {
        order.status = OrderStatus.PAID;
        order.paymentMethod = paymentMethod;
        order.paidAt = now;
      }

      const saved = await manager.save(Order, lockedOrders);

      // Free the table since all orders are now paid
      await this.freeTableIfAllPaid(tableId, manager);

      return saved;
    });

    // Emit status change for each order
    for (const order of paidOrders) {
      const payload = {
        trackingCode: order.trackingCode,
        orderId: order.id,
        status: order.status,
      };
      this.realtimeService.emitToRoom(`order:track:${order.trackingCode}`, 'order:status-changed', payload);
      this.realtimeService.emit('order:status-changed', payload);
    }

    this.logger.log(`Split checkout: ${paidOrders.length} orders paid for table ${tableId}`);

    return paidOrders;
  }

  // ────────────────────────────────────────────────────────────
  //  PAYMENT BUSSINESS
  // ────────────────────────────────────────────────────────────
  listCustomerPaymentMethods() {
    const methods = [
      {
        id: PaymentProvider.VNPAY,
        name: 'VNPay',
        description: 'Thanh toán trực tuyến qua VNPay',
      },
    ];

    if (this.stripePaymentService.isConfigured()) {
      methods.push({
        id: PaymentProvider.STRIPE,
        name: 'Stripe',
        description: 'Thanh toán trực tuyến bằng thẻ qua Stripe',
      });
    }

    return methods;
  }

  async createCustomerPayment(dto: CreateCustomerPaymentDto, ipAddr: string) {
    return this.createOnlinePayment(dto, ipAddr, 'customer');
  }

  async createStaffPayment(
    dto: CreateStaffPaymentDto,
    ipAddr: string,
  ) {
    const orders = await this.dataSource.manager.find(Order, {
      where: {
        tableId: dto.tableId,
        id: In(dto.orderIds),
      },
    });
    if (orders.length !== dto.orderIds.length) {
      throw new NotFoundException({
        message: 'One or more selected orders were not found for this table',
        errorCode: ErrorCode.ORDER_NOT_FOUND,
      });
    }

    return this.createOnlinePayment(
      {
        tableId: dto.tableId,
        trackingCodes: orders.map((order) => order.trackingCode),
        provider: dto.provider,
      },
      ipAddr,
      'staff',
    );
  }

  private async createOnlinePayment(
    dto: CreateCustomerPaymentDto,
    ipAddr: string,
    returnTarget: 'customer' | 'staff',
  ) {
    const table = await this.tableService.findById(dto.tableId);
    if (table.status === TableStatus.CLOSED) {
      throw new BadRequestException({
        message: 'Table is currently closed',
        errorCode: ErrorCode.TABLE_CLOSED,
      });
    }

    const trackingCodes = dto.trackingCodes.map((code) => code.trim());
    if (new Set(trackingCodes).size !== trackingCodes.length) {
      throw new BadRequestException({
        message: 'Duplicate tracking codes are not allowed',
        errorCode: ErrorCode.VALIDATION_ERROR,
      });
    }

    if (
      dto.provider !== PaymentProvider.VNPAY &&
      dto.provider !== PaymentProvider.STRIPE
    ) {
      throw new BadRequestException({
        message: 'The selected payment provider is not available',
        errorCode: ErrorCode.VALIDATION_ERROR,
      });
    }
    if (dto.provider === PaymentProvider.STRIPE) {
      this.stripePaymentService.assertConfigured();
    }

    const paymentResult = await this.dataSource.transaction(async (manager) => {
      const orders = await manager.find(Order, {
        where: {
          tableId: dto.tableId,
          trackingCode: In(trackingCodes),
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (orders.length !== trackingCodes.length) {
        throw new NotFoundException({
          message: 'One or more selected orders were not found for this table',
          errorCode: ErrorCode.ORDER_NOT_FOUND,
        });
      }

      if (orders.some((order) => order.status !== OrderStatus.SERVED)) {
        throw new BadRequestException({
          message: 'Only served orders can be paid online',
          errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
        });
      }

      const orderIds = orders.map((order) => order.id);
      await this.assertNoPendingOrderCancellation(manager, orderIds);
      const pendingPayment = await manager
        .createQueryBuilder(PaymentTransaction, 'payment')
        .innerJoin('payment.orders', 'order')
        .where('payment.status = :status', { status: PaymentStatus.PENDING })
        .andWhere('payment.expiresAt > :now', { now: new Date() })
        .andWhere('order.id IN (:...orderIds)', { orderIds })
        .getOne();

      if (pendingPayment) {
        throw new ConflictException({
          message: 'A payment for one or more selected orders is already in progress',
          errorCode: ErrorCode.PAYMENT_IN_PROGRESS,
        });
      }

      const amount = orders.reduce(
        (total, order) => total + Number(order.totalAmount),
        0,
      );
      if (
        dto.provider === PaymentProvider.STRIPE &&
        (!Number.isSafeInteger(amount) || amount <= 0)
      ) {
        throw new BadRequestException(
          'Stripe requires a positive whole VND amount',
        );
      }

      const id = randomUUID();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      const vnpExpireDate = dateFormat(getDateInGMT7(expiresAt));
      let paymentUrl = '';
      if (dto.provider === PaymentProvider.VNPAY) {
        const returnUrl =
          returnTarget === 'staff'
            ? this.configService.getOrThrow<string>('vnpay.returnUrl')
            : new URL(
                this.configService.getOrThrow<string>('customerAppUrl'),
              ).toString();
        if (returnTarget === 'customer') {
          const customerReturnUrl = new URL(returnUrl);
          customerReturnUrl.searchParams.set('tableId', dto.tableId);
          customerReturnUrl.searchParams.set('paymentReturn', 'vnpay');
          paymentUrl = this.vnpayService.buildPaymentUrl({
            vnp_Amount: amount,
            vnp_OrderInfo: `Thanh toan ${orders.length} don hang`,
            vnp_TxnRef: id,
            vnp_IpAddr: ipAddr,
            vnp_ReturnUrl: customerReturnUrl.toString(),
            vnp_ExpireDate: vnpExpireDate,
          });
        } else {
          paymentUrl = this.vnpayService.buildPaymentUrl({
            vnp_Amount: amount,
            vnp_OrderInfo: `Thanh toan ${orders.length} don hang`,
            vnp_TxnRef: id,
            vnp_IpAddr: ipAddr,
            vnp_ReturnUrl: returnUrl,
            vnp_ExpireDate: vnpExpireDate,
          });
        }

      }

      const payment = new PaymentTransaction();
      payment.id = id;
      payment.provider = dto.provider;
      payment.status = PaymentStatus.PENDING;
      payment.tableId = dto.tableId;
      payment.orders = orders;
      payment.amount = amount;
      payment.expiresAt = expiresAt;
      payment.gatewayTransactionNo = null;
      payment.failureReason = null;
      payment.paidAt = null;
      await manager.save(PaymentTransaction, payment);

      return {
        provider: payment.provider,
        reference: payment.id,
        amount,
        orderCount: orders.length,
        paymentUrl,
      };
    });

    if (dto.provider === PaymentProvider.VNPAY) {
      return paymentResult;
    }

    let sessionUrl: string;
    try {
      const session = await this.stripePaymentService.createCheckoutSession(
        paymentResult.reference,
        dto.tableId,
        paymentResult.orderCount,
        paymentResult.amount,
        returnTarget,
      );
      if (!session.url) {
        throw new InternalServerErrorException(
          'Stripe did not return a Checkout URL',
        );
      }
      sessionUrl = session.url;
      await this.dataSource
        .getRepository(PaymentTransaction)
        .update(paymentResult.reference, {
          gatewayTransactionNo: session.id,
          expiresAt: new Date(session.expires_at * 1000),
        });
    } catch (error) {
      await this.dataSource
        .getRepository(PaymentTransaction)
        .update(paymentResult.reference, {
          status: PaymentStatus.FAILED,
          failureReason: 'Stripe Checkout session creation failed',
        });
      this.logger.error('Failed to create a Stripe Checkout session');
      throw error;
    }

    return { ...paymentResult, paymentUrl: sessionUrl };
  }

  async getBankList() {
    return await this.vnpayService.getBankList();
  }

  async handleCustomerStripeReturn(sessionId: string) {
    if (!sessionId?.trim()) {
      throw new BadRequestException('Stripe Checkout session ID is required');
    }

    const session =
      await this.stripePaymentService.retrieveCheckoutSession(sessionId);
    return this.completeStripePayment(session);
  }

  async cancelStaffStripePayment(paymentId: string): Promise<VnpayReturn> {
    const payment = await this.dataSource
      .getRepository(PaymentTransaction)
      .findOne({ where: { id: paymentId } });
    if (!payment || payment.provider !== PaymentProvider.STRIPE) {
      throw new NotFoundException('Stripe payment transaction not found');
    }

    if (payment.status !== PaymentStatus.PENDING) {
      return {
        isSuccess: payment.status === PaymentStatus.SUCCESS,
        message:
          payment.status === PaymentStatus.SUCCESS
            ? 'Payment successful'
            : 'Payment transaction is not pending',
      };
    }
    if (!payment.gatewayTransactionNo) {
      throw new ConflictException('Stripe Checkout session is not available');
    }

    let session = await this.stripePaymentService.retrieveCheckoutSession(
      payment.gatewayTransactionNo,
    );
    if (session.status === 'open') {
      session = await this.stripePaymentService.expireCheckoutSession(
        session.id,
      );
    }
    if (session.status === 'complete' && session.payment_status === 'paid') {
      return this.completeStripePayment(session);
    }
    if (session.status === 'expired') {
      await this.failStripePayment(session, 'Checkout canceled by cashier');
      return { isSuccess: false, message: 'Payment was canceled' };
    }

    return {
      isSuccess: false,
      message: 'Stripe payment is still processing',
    };
  }

  async handleStripeWebhook(
    payload: Buffer | undefined,
    signature: string | undefined,
  ): Promise<void> {
    const event = this.stripePaymentService.constructWebhookEvent(
      payload,
      signature,
    );

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await this.completeStripePayment(
          event.data.object as Stripe.Checkout.Session,
        );
        break;
      case 'checkout.session.async_payment_failed':
        await this.failStripePayment(
          event.data.object as Stripe.Checkout.Session,
          'Stripe asynchronous payment failed',
        );
        break;
      case 'checkout.session.expired':
        await this.failStripePayment(
          event.data.object as Stripe.Checkout.Session,
          'Stripe Checkout session expired',
        );
        break;
      default:
        this.logger.debug(`Ignoring Stripe event ${event.type}`);
    }
  }

  async createPaymentQr(orderId: number, ipAddr: string): Promise<string> {
    const order = await this.findById(orderId);

    if (order.status !== OrderStatus.SERVED) {
      throw new BadRequestException({
        message: 'Order is not payable',
        errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
      });
    }
    await this.assertNoPendingCustomerPayment(this.dataSource.manager, [order.id]);

    // Build a VNPay redirect URL (the browser is sent to VNPay's payment page).
    // `buildPaymentUrl` signs the URL with the merchant secret and returns a
    // string; `vnp_ReturnUrl` is where VNPay sends the browser back afterwards.
    const paymentUrl = this.vnpayService.buildPaymentUrl({
      vnp_Amount: order.totalAmount,
      vnp_OrderInfo: `Thanh toan don hang ${order.id}`,
      vnp_TxnRef: order.id.toString(),
      vnp_IpAddr: ipAddr,
      vnp_ReturnUrl: this.configService.getOrThrow<string>('vnpay.returnUrl'),
      vnp_ExpireDate: dateFormat(
        getDateInGMT7(new Date(Date.now() + 30 * 60 * 1000)),
      ),
    });
    return paymentUrl;
  }

  async handleVnpayIpn(query: any): Promise<VnpayIpnResponse> {
    const verification = await this.vnpayService.verifyIpnCall(query);
    if (!verification.isVerified) {
      return { RspCode: '97', Message: 'Fail checksum' };
    }

    const transactionReference = String(query.vnp_TxnRef ?? '');
    if (
      !transactionReference ||
      query.vnp_ResponseCode === undefined ||
      query.vnp_TransactionStatus === undefined
    ) {
      return { RspCode: '99', Message: 'Invalid request' };
    }

    if (PAYMENT_TRANSACTION_ID_REGEX.test(transactionReference)) {
      const result = await this.completeCustomerPayment(
        transactionReference,
        query,
      );
      if (result.isSuccess) {
        return { RspCode: '00', Message: 'Confirm Success' };
      }

      switch (result.message) {
        case 'Payment transaction not found':
        case 'Payment provider does not match':
          return { RspCode: '01', Message: 'Order not found' };
        case 'Invalid amount':
          return { RspCode: '04', Message: 'Invalid amount' };
        case 'Payment transaction is not pending':
        case 'One or more orders are no longer payable':
          return { RspCode: '02', Message: 'Order already confirmed' };
        case 'Payment was not completed':
          return { RspCode: '00', Message: 'Confirm Success' };
        default:
          return { RspCode: '99', Message: 'Unknown error' };
      }
    }

    if (!/^\d+$/.test(transactionReference)) {
      return { RspCode: '01', Message: 'Invalid TxnRef' };
    }
    const orderId = Number(transactionReference);
    if (!Number.isSafeInteger(orderId)) {
      return { RspCode: '01', Message: 'Invalid TxnRef' };
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) {
        return {
          response: { RspCode: '01', Message: 'Order not found' },
          order: null,
        };
      }
      if (Number(query.vnp_Amount) !== Number(order.totalAmount) * 100) {
        return {
          response: { RspCode: '04', Message: 'Invalid amount' },
          order: null,
        };
      }
      if (order.status === OrderStatus.PAID) {
        return {
          response: { RspCode: '02', Message: 'Order already confirmed' },
          order: null,
        };
      }
      if (order.status !== OrderStatus.SERVED) {
        return {
          response: { RspCode: '02', Message: 'Order status invalid' },
          order: null,
        };
      }
      if (
        query.vnp_ResponseCode !== '00' ||
        query.vnp_TransactionStatus !== '00'
      ) {
        return {
          response: { RspCode: '00', Message: 'Confirm Success' },
          order: null,
        };
      }

      order.paidAt = new Date();
      order.paymentMethod = PaymentMethod.TRANSFER;
      order.status = OrderStatus.PAID;
      const savedOrder = await manager.save(Order, order);
      await this.freeTableIfAllPaid(savedOrder.tableId, manager);
      return {
        response: { RspCode: '00', Message: 'Confirm Success' },
        order: savedOrder,
      };
    });

    if (result.order) {
      const payload = {
        trackingCode: result.order.trackingCode,
        orderId: result.order.id,
        status: result.order.status,
      };
      this.realtimeService.emitToRoom(
        `order:track:${result.order.trackingCode}`,
        'order:status-changed',
        payload,
      );
      this.realtimeService.emit('order:status-changed', payload);
    }

    return result.response;
  }

  async handleVnpayReturn(query: any): Promise<VnpayReturn> {
    const verification = await this.vnpayService.verifyReturnUrl(query);
    if (!verification.isVerified) {
      return { isSuccess: false, message: 'Invalid signature' };
    }

    const transactionReference = String(query.vnp_TxnRef ?? '');
    if (PAYMENT_TRANSACTION_ID_REGEX.test(transactionReference)) {
      return this.completeCustomerPayment(transactionReference, query);
    }

    const result = await this.handleVnpayIpn(query);
    if (result.RspCode !== '00') {
      return { isSuccess: false, message: result.Message };
    }

    const orderId = Number(transactionReference);

    if (Number.isNaN(orderId)) {
      return { isSuccess: false, message: 'Invalid transaction reference' };
    }

    const order = await this.findById(orderId);

    if (!order) {
      return { isSuccess: false, message: 'Order not found' };
    }
    if (Number(query.vnp_Amount) !== order.totalAmount * 100) {
      return { isSuccess: false, message: 'Invalid amount' };
    }

    const isSuccess = query.vnp_ResponseCode === '00' && query.vnp_TransactionStatus === '00';

    return {
      isSuccess: isSuccess,
      data: { orderId: order.id, amount: order.totalAmount },
      message: isSuccess ? 'Payment successful' : 'Payment failed',
    };
  }

  private async completeCustomerPayment(
    reference: string,
    query: Record<string, string>,
  ): Promise<VnpayReturn> {
    const result: VnpayReturn & { orders?: Order[] } = await this.dataSource.transaction(async (manager) => {
      const payment = await manager.findOne(PaymentTransaction, {
        where: { id: reference },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        return { isSuccess: false, message: 'Payment transaction not found' };
      }
      if (payment.provider !== PaymentProvider.VNPAY) {
        return { isSuccess: false, message: 'Payment provider does not match' };
      }

      if (payment.status === PaymentStatus.SUCCESS) {
        const orderCount = await manager
          .createQueryBuilder(Order, 'paidOrder')
          .innerJoin(
            'payment_transaction_orders',
            'paymentOrder',
            'paymentOrder.order_id = paidOrder.id',
          )
          .where('paymentOrder.payment_transaction_id = :paymentId', {
            paymentId: payment.id,
          })
          .getCount();
        return {
          isSuccess: true,
          data: {
            tableId: payment.tableId,
            orderCount,
            amount: Number(payment.amount),
          },
          message: 'Payment successful',
        };
      }

      if (payment.status !== PaymentStatus.PENDING) {
        return { isSuccess: false, message: 'Payment transaction is not pending' };
      }

      const amount = Number(payment.amount);
      if (Number(query.vnp_Amount) !== amount * 100) {
        payment.status = PaymentStatus.FAILED;
        payment.failureReason = 'Invalid amount';
        await manager.save(PaymentTransaction, payment);
        return { isSuccess: false, message: 'Invalid amount' };
      }

      if (query.vnp_ResponseCode !== '00' || query.vnp_TransactionStatus !== '00') {
        payment.status = PaymentStatus.FAILED;
        payment.failureReason = 'Payment was not completed';
        await manager.save(PaymentTransaction, payment);
        return { isSuccess: false, message: 'Payment was not completed' };
      }

      const orders = await manager
        .createQueryBuilder(Order, 'paidOrder')
        .innerJoin(
          'payment_transaction_orders',
          'paymentOrder',
          'paymentOrder.order_id = paidOrder.id',
        )
        .where('paymentOrder.payment_transaction_id = :paymentId', {
          paymentId: payment.id,
        })
        .setLock('pessimistic_write')
        .getMany();

      if (!orders.length || orders.some((order) => order.status !== OrderStatus.SERVED)) {
        payment.status = PaymentStatus.FAILED;
        payment.failureReason = 'One or more orders are no longer payable';
        await manager.save(PaymentTransaction, payment);
        return {
          isSuccess: false,
          message: 'One or more orders are no longer payable',
        };
      }

      const paidAt = new Date();
      for (const order of orders) {
        order.status = OrderStatus.PAID;
        order.paymentMethod = PaymentMethod.VNPAY;
        order.paidAt = paidAt;
      }
      await manager.save(Order, orders);

      payment.status = PaymentStatus.SUCCESS;
      payment.gatewayTransactionNo = query.vnp_TransactionNo ?? null;
      payment.failureReason = null;
      payment.paidAt = paidAt;
      await manager.save(PaymentTransaction, payment);
      await this.freeTableIfAllPaid(payment.tableId, manager);

      return {
        isSuccess: true,
        data: {
          tableId: payment.tableId,
          orderCount: orders.length,
          amount,
        },
        message: 'Payment successful',
        orders,
      };
    });

    if (result.isSuccess && result.orders) {
      for (const order of result.orders) {
        const payload = {
          trackingCode: order.trackingCode,
          orderId: order.id,
          status: order.status,
        };
        this.realtimeService.emitToRoom(
          `order:track:${order.trackingCode}`,
          'order:status-changed',
          payload,
        );
        this.realtimeService.emit('order:status-changed', payload);
      }
    }

    const { orders: _orders, ...response } = result;
    return response;
  }

  private async completeStripePayment(
    session: Stripe.Checkout.Session,
  ): Promise<VnpayReturn> {
    const paymentId = session.metadata?.paymentId;
    if (!paymentId) {
      throw new BadRequestException('Stripe session is missing payment metadata');
    }

    const result: VnpayReturn & { orders?: Order[] } =
      await this.dataSource.transaction(async (manager) => {
        const payment = await manager.findOne(PaymentTransaction, {
          where: { id: paymentId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!payment || payment.provider !== PaymentProvider.STRIPE) {
          throw new NotFoundException('Stripe payment transaction not found');
        }
        if (payment.gatewayTransactionNo !== session.id) {
          throw new ConflictException(
            'Stripe Checkout session does not match the payment transaction',
          );
        }
        if (
          session.client_reference_id !== payment.id ||
          session.metadata?.tableId !== payment.tableId
        ) {
          throw new BadRequestException(
            'Stripe Checkout session metadata does not match the payment',
          );
        }

        if (payment.status === PaymentStatus.SUCCESS) {
          const orderCount = await manager
            .createQueryBuilder(Order, 'paidOrder')
            .innerJoin(
              'payment_transaction_orders',
              'paymentOrder',
              'paymentOrder.order_id = paidOrder.id',
            )
            .where('paymentOrder.payment_transaction_id = :paymentId', {
              paymentId: payment.id,
            })
            .getCount();
          return {
            isSuccess: true,
            data: {
              tableId: payment.tableId,
              orderCount,
              amount: Number(payment.amount),
            },
            message: 'Payment successful',
          };
        }

        if (payment.status !== PaymentStatus.PENDING) {
          return {
            isSuccess: false,
            message: 'Payment transaction is not pending',
          };
        }

        if (session.status !== 'complete' || session.payment_status !== 'paid') {
          return {
            isSuccess: false,
            message: 'Stripe has not confirmed this payment yet',
          };
        }

        const amount = Number(payment.amount);
        if (
          session.currency !== 'vnd' ||
          session.amount_total !== amount ||
          !Number.isSafeInteger(amount)
        ) {
          payment.status = PaymentStatus.FAILED;
          payment.failureReason = 'Invalid Stripe currency or amount';
          await manager.save(PaymentTransaction, payment);
          return { isSuccess: false, message: 'Invalid payment amount' };
        }

        const orders = await manager
          .createQueryBuilder(Order, 'paidOrder')
          .innerJoin(
            'payment_transaction_orders',
            'paymentOrder',
            'paymentOrder.order_id = paidOrder.id',
          )
          .where('paymentOrder.payment_transaction_id = :paymentId', {
            paymentId: payment.id,
          })
          .setLock('pessimistic_write')
          .getMany();

        if (
          !orders.length ||
          orders.some((order) => order.status !== OrderStatus.SERVED)
        ) {
          payment.status = PaymentStatus.FAILED;
          payment.failureReason = 'One or more orders are no longer payable';
          await manager.save(PaymentTransaction, payment);
          return {
            isSuccess: false,
            message: 'One or more orders are no longer payable',
          };
        }

        const paidAt = new Date();
        for (const order of orders) {
          order.status = OrderStatus.PAID;
          order.paymentMethod = PaymentMethod.STRIPE;
          order.paidAt = paidAt;
        }
        await manager.save(Order, orders);

        payment.status = PaymentStatus.SUCCESS;
        payment.failureReason = null;
        payment.paidAt = paidAt;
        await manager.save(PaymentTransaction, payment);
        await this.freeTableIfAllPaid(payment.tableId, manager);

        return {
          isSuccess: true,
          data: {
            tableId: payment.tableId,
            orderCount: orders.length,
            amount,
          },
          message: 'Payment successful',
          orders,
        };
      });

    if (result.isSuccess && result.orders) {
      for (const order of result.orders) {
        const payload = {
          trackingCode: order.trackingCode,
          orderId: order.id,
          status: order.status,
        };
        this.realtimeService.emitToRoom(
          `order:track:${order.trackingCode}`,
          'order:status-changed',
          payload,
        );
        this.realtimeService.emit('order:status-changed', payload);
      }
    }

    const { orders: _orders, ...response } = result;
    return response;
  }

  private async failStripePayment(
    session: Stripe.Checkout.Session,
    reason: string,
  ): Promise<void> {
    const paymentId = session.metadata?.paymentId;
    if (!paymentId) {
      throw new BadRequestException('Stripe session is missing payment metadata');
    }

    await this.dataSource.transaction(async (manager) => {
      const payment = await manager.findOne(PaymentTransaction, {
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment || payment.provider !== PaymentProvider.STRIPE) {
        throw new NotFoundException('Stripe payment transaction not found');
      }
      if (payment.gatewayTransactionNo !== session.id) {
        throw new ConflictException(
          'Stripe Checkout session does not match the payment transaction',
        );
      }
      if (
        session.client_reference_id !== payment.id ||
        session.metadata?.tableId !== payment.tableId
      ) {
        throw new BadRequestException(
          'Stripe Checkout session metadata does not match the payment',
        );
      }
      if (payment.status === PaymentStatus.PENDING) {
        payment.status = PaymentStatus.FAILED;
        payment.failureReason = reason;
        await manager.save(PaymentTransaction, payment);
      }
    });
  }

  // ────────────────────────────────────────────────────────────
  //  PRIVATE HELPERS
  // ────────────────────────────────────────────────────────────

  /**
   * Check if all orders for a table are terminal (PAID or CANCEL).
   * If so, set the table as available (free).
   */
  private async freeTableIfAllPaid(tableId: string, manager: EntityManager): Promise<void> {
    const activeCount = await manager.count(Order, {
      where: {
        tableId,
        status: In([OrderStatus.NEW, OrderStatus.PREPARING, OrderStatus.SERVED]),
      },
    });

    if (activeCount === 0) {
      const table = await manager.findOne(Table, { where: { id: tableId } });
      if (table && table.status !== TableStatus.AVAILABLE) {
        table.status = TableStatus.AVAILABLE;
        await manager.save(table);
        this.logger.log(`Table ${table.name} is now free (all orders terminal)`);

        this.realtimeService.emit('table:status-changed', {
          tableId,
          status: TableStatus.AVAILABLE,
        });
      }
    }
  }

  private async assertNoPendingCustomerPayment(
    manager: EntityManager,
    orderIds: number[],
  ): Promise<void> {
    if (!orderIds.length) return;

    const pendingPayment = await manager
      .createQueryBuilder(PaymentTransaction, 'payment')
      .innerJoin('payment.orders', 'order')
      .where('payment.status = :status', { status: PaymentStatus.PENDING })
      .andWhere('payment.expiresAt > :now', { now: new Date() })
      .andWhere('order.id IN (:...orderIds)', { orderIds })
      .getOne();

    if (pendingPayment) {
      throw new ConflictException({
        message: 'A customer online payment is already in progress for one or more orders',
        errorCode: ErrorCode.PAYMENT_IN_PROGRESS,
      });
    }
  }

  private async assertNoPendingOrderCancellation(
    manager: EntityManager,
    orderIds: number[],
  ): Promise<void> {
    if (!orderIds.length) return;

    const pendingRequest = await manager
      .createQueryBuilder(OrderCancellation, 'cancellation')
      .where('cancellation.status = :status', {
        status: OrderCancellationStatus.PENDING,
      })
      .andWhere('cancellation.orderId IN (:...orderIds)', { orderIds })
      .getOne();

    if (pendingRequest) {
      throw new ConflictException({
        message: 'Resolve the pending cancellation request before accepting payment',
        errorCode: ErrorCode.INVALID_ORDER_STATUS_TRANSITION,
      });
    }
  }

  /**
   * Check if the generated nanoid already exists
   * if not, return Tracking Code
   */
  private async generateTrackingCode(): Promise<string> {
    for (let i = 0; i < 5; i++) {
      const trackingCode = generateTrackingCode();
      const existed = await this.orderRepository.findByTrackingCode(trackingCode);

      if (existed) {
        continue;
      }
      return trackingCode;
    }

    throw new InternalServerErrorException({
      message: 'Unable to generate unique tracking code after 5 attempts.',
      errorCode: ErrorCode.INTERNAL_SERVER_ERROR,
    });
  }
}
