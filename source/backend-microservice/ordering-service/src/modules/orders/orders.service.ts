import { isUUID } from 'class-validator';
import { Injectable, Inject, BadRequestException, NotFoundException, Logger, InternalServerErrorException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { generateTrackingCode } from '@common/utils/tracking-code.util.js';
import { ORDER_REPO_TOKEN, REALTIME_SERVICE_TOKEN } from '@common/constants.js';
import {
  OrderCancellationStatus,
  OrderStatus,
  PaymentMethod,
  TableStatus,
} from '@common/enums.js';
import { ErrorCode } from '@common/error-codes.js';
import type { IOrderRepository, OrderQueryOptions } from './repositories/order.repository.interface.js';
import type { IRealtimeService } from '@modules/realtime/realtime.service.interface.js';
import { TableService } from '@modules/tables/table.service.js';
import { CatalogClient } from './catalog.client.js';
import { CreateOrderDto } from './dtos/create-order.dto.js';
import { UpdateOrderStatusDto } from './dtos/update-order-status.dto.js';
import { Order } from './entities/order.entity.js';
import { OrderItem } from './entities/order-item.entity.js';
import { PaginationDto } from '@common/dtos/pagination.dto.js';
import { Table } from '@modules/tables/table.entity.js';
import { OrderCancellation } from './entities/order-cancellation.entity.js';
import { CreateOrderCancellationDto } from './dtos/create-order-cancellation.dto.js';
import {
  DecideOrderCancellationDto,
  OrderCancellationDecision,
} from './dtos/decide-order-cancellation.dto.js';

const STATE_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.NEW]: [OrderStatus.PREPARING, OrderStatus.CANCEL],
  [OrderStatus.PREPARING]: [OrderStatus.SERVED, OrderStatus.CANCEL],
  [OrderStatus.SERVED]: [OrderStatus.PAID, OrderStatus.CANCEL],
  [OrderStatus.PAID]: [],
  [OrderStatus.CANCEL]: [],
};

import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { type PaymentEvent,success } from '../../messaging/payment.contract.js';
export interface Selection{
 id:string;tableCode?:string;tableId?:number;orderIds?:number[];trackingCodes?:string[];method:PaymentMethod;single?:boolean;
}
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


    @InjectRepository(OrderCancellation)
    private readonly orderCancellationRepository: Repository<OrderCancellation>,
  ) {}

  //  PUBLIC CUSTOMER ENDPOINTS

  async createOrder(dto: CreateOrderDto): Promise<Order> {
    // 1. Validate table
    const table = await this.tableService.findByTableCode(dto.tableCode);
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

  async findCustomerActiveOrdersByTableCode(tableCode: string): Promise<Order[]> {
    const table = await this.tableService.findByTableCode(tableCode);
    if (table.status !== TableStatus.OCCUPIED) {
      return [];
    }

    return this.orderRepository.findActiveOrdersWithItemsByTableId(table.id);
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
    actor?: OrderCancellationActor, authorization?:string,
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


    if(dto.status===OrderStatus.PAID){
      if(!dto.paymentMethod) throw new BadRequestException({message:'Payment method is required',errorCode:ErrorCode.VALIDATION_ERROR});
      const response=await fetch(process.env.PAYMENT_URL+'/api/payments/checkout-orders',{
        method:'POST',redirect:'error',headers:{'content-type':'application/json',authorization:authorization||''},
        body:JSON.stringify({tableId:order.tableId,orderIds:[id],paymentMethod:dto.paymentMethod}),signal:AbortSignal.timeout(8000)
      }).catch(()=>{throw new ServiceUnavailableException('Payment service unavailable')});
      const result=await response.json();
      if(!response.ok) throw new HttpException(result,response.status);
      return result.data[0];
    }
    const savedOrder=await this.dataSource.transaction(async manager=>{
      const current=await manager.findOne(Order,{where:{id},lock:{mode:'pessimistic_write'}});
      if(!current||!STATE_TRANSITIONS[current.status].includes(dto.status)) throw new ConflictException('Order state changed');
      current.status=dto.status;
      return manager.save(Order,current);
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

  async reserve(input:Selection){
    const {id,method,orderIds,trackingCodes}=input;
    if(!Object.values(PaymentMethod).includes(method))throw new BadRequestException('Unknown payment method');
    const online=[PaymentMethod.STRIPE,PaymentMethod.VNPAY].includes(method);
    if (input.tableCode) {
      const table = await this.tableService.findByTableCode(input.tableCode);
      input = { ...input, tableId: table.id };
    }
    if(!input.tableId && !(input.single&&orderIds?.length===1)) throw new BadRequestException('Missing table');
    if(online&&!orderIds&&!trackingCodes)throw new BadRequestException('Missing orders');
    const selected=orderIds??trackingCodes;
    if(selected&&(!selected.length||new Set<string|number>(selected).size!==selected.length))throw new BadRequestException('Duplicate or empty selection');
    return this.dataSource.transaction(async m=>{
      await m.query("SET LOCAL lock_timeout='2s'");
      const orders=await m.find(Order,{where:{
        ...(input.tableId?{tableId:input.tableId}:{}),
        ...(orderIds?{id:In(orderIds)}:trackingCodes?{trackingCode:In(trackingCodes)}:{status:In([OrderStatus.NEW,OrderStatus.PREPARING,OrderStatus.SERVED])})
      },order:{id:'ASC'},lock:{mode:'pessimistic_write'}});
      if(selected&&orders.length!==selected.length)throw new NotFoundException({message:'Order not found for table',errorCode:ErrorCode.ORDER_NOT_FOUND});
      const tableId=input.tableId??orders[0]?.tableId;
      const table=await m.findOne(Table,{where:{id:tableId}});
      if(!table)throw new NotFoundException('Table not found');
      if(online&&table.status===TableStatus.CLOSED)throw new BadRequestException({message:'Table is currently closed',errorCode:ErrorCode.TABLE_CLOSED});
      if(!orders.length||orders.some(o=>[OrderStatus.PAID,OrderStatus.CANCEL].includes(o.status)||(online&&o.status!==OrderStatus.SERVED)))
        throw new BadRequestException({message:'Order is not payable',errorCode:ErrorCode.INVALID_ORDER_STATUS_TRANSITION});
      const ids=orders.map(o=>o.id);
      await this.assertNoPendingCustomerPayment(m,ids);
      await this.assertNoPendingOrderCancellation(m,ids);
      const amount=orders.reduce((n,o)=>n+Math.round(Number(o.totalAmount)*100),0)/100;
      if(amount<=0||!Number.isFinite(amount)||(method===PaymentMethod.STRIPE&&!Number.isSafeInteger(amount)))throw new BadRequestException('Invalid payment amount');
      await m.query('INSERT INTO checkout_reservations(order_id,payment_id,method,amount) SELECT id,$1,$2,total_amount FROM orders WHERE id=ANY($3)',[id,method,ids]);
      return {tableId,tableCode:table.tableCode,orderIds:ids,amount};
    });
  }

  async transfer(input: {previousId:string; id:string; tableId:number; method:PaymentMethod;
    previousMethod:PaymentMethod; orderIds:number[]; amount:number}) {
    const {previousId,id,tableId,method,previousMethod,orderIds,amount}=input;
    if (!isUUID(previousId) || !isUUID(id) || previousId.toLowerCase()===id.toLowerCase() ||
        !Number.isSafeInteger(tableId) || !Number.isFinite(amount) || amount<=0 ||
        !Array.isArray(orderIds) || !orderIds.length || orderIds.some(n=>!Number.isSafeInteger(n)||n<1) ||
        new Set(orderIds).size!==orderIds.length || !Object.values(PaymentMethod).includes(method) ||
        ![PaymentMethod.VNPAY,PaymentMethod.STRIPE].includes(previousMethod) || method===previousMethod)
      throw new BadRequestException('Invalid transfer');
    const ids=[...orderIds].sort((a,b)=>a-b);
    return this.dataSource.transaction(async m=>{
      await m.query("SET LOCAL lock_timeout='2s'");
      // Serialize both ends, including a retry that arrives before the first response.
      for (const key of [previousId,id].sort())
        await m.query('SELECT pg_advisory_xact_lock(7133,hashtext($1))',[key]);
      const [prior]=await m.query('SELECT * FROM checkout_transfers WHERE previous_id=$1 OR payment_id=$2',[previousId,id]);
      if (prior) {
        const q=prior.quote;
        if (prior.previous_id!==previousId || prior.payment_id!==id || prior.method!==method ||
            q.previousMethod!==previousMethod || q.tableId!==tableId || q.amount!==amount ||
            q.orderIds.join()!==ids.join()) throw new ConflictException('Transfer already claimed');
        return q;
      }
      const orders=await m.find(Order,{where:{id:In(ids),tableId},order:{id:'ASC'},lock:{mode:'pessimistic_write'}});
      const table=await m.findOne(Table,{where:{id:tableId},lock:{mode:'pessimistic_read'}});
      const holds=await m.query('SELECT * FROM checkout_reservations WHERE payment_id IN ($1,$2) ORDER BY order_id FOR UPDATE',[previousId,id]);
      const used=await m.query('SELECT 1 FROM checkout_results WHERE payment_id IN ($1,$2)',[previousId,id]);
      if (!table || table.status===TableStatus.CLOSED || used.length || orders.length!==ids.length ||
          holds.length!==ids.length || orders.some((ord,i)=>ord.status!==OrderStatus.SERVED ||
            holds[i].payment_id!==previousId || holds[i].order_id!==ord.id ||
            holds[i].method!==previousMethod || Number(holds[i].amount)!==Number(ord.totalAmount)) ||
          orders.reduce((sum,ord)=>sum+Math.round(Number(ord.totalAmount)*100),0)!==Math.round(amount*100) ||
          (method===PaymentMethod.STRIPE && !Number.isSafeInteger(amount)))
        throw new ConflictException('Reservation mismatch');
      await this.assertNoPendingOrderCancellation(m,ids);
      const [,changed]=await m.query('UPDATE checkout_reservations SET payment_id=$2, method=$3, created_at=now() WHERE payment_id=$1',[previousId,id,method]);
      if (changed!==ids.length) throw new ConflictException('Incomplete transfer');
      const quote={tableId,tableCode:table.tableCode,orderIds:ids,amount,previousMethod};
      await m.query('INSERT INTO checkout_transfers(previous_id,payment_id,method,quote) VALUES($1,$2,$3,$4)',[previousId,id,method,quote]);
      return quote;
    });
  }

  async abandon(id:string){
    await this.dataSource.query('DELETE FROM checkout_reservations WHERE payment_id=$1',[id]);
    return {released:true};
  }
  async result(id:string){
    const [row]=await this.dataSource.query('SELECT * FROM checkout_results WHERE payment_id=$1',[id]);
    if(!row){
      const holds=await this.dataSource.query(`
        SELECT r.order_id, r.method, r.amount, o.table_id,
               (o.status='SERVED' AND o.total_amount=r.amount AND t.status<>'CLOSED'
                AND NOT EXISTS (SELECT 1 FROM order_cancellations c WHERE c.order_id=o.id AND c.status='PENDING')) AS payable
        FROM checkout_reservations r JOIN orders o ON o.id=r.order_id
        JOIN tables t ON t.id=o.table_id
        WHERE r.payment_id=$1 ORDER BY r.order_id`,[id]);
      return {holds};
    }
    return row?{eventId:row.event_id,succeeded:row.succeeded,orders:await this.dataSource.manager.find(Order,{where:{id:In(row.order_ids)}})}:{};
  }

  async applyPayment(event:PaymentEvent){
    const {paymentId,orderIds,amount,tableId,method}=event.data;
    const succeeded=event.eventType===success;
    const updated=await this.dataSource.transaction(async m=>{
      await m.query("SET LOCAL statement_timeout='3s'");
      const inserted=await m.query('INSERT INTO processed_events(event_id,event_type) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING event_id',[event.eventId,event.eventType]);
      if(!inserted.length)return [];
      const rows=await m.find(Order,{where:{id:In(orderIds),tableId},order:{id:'ASC'},lock:{mode:'pessimistic_write'}});
      const holds=await m.query('SELECT * FROM checkout_reservations WHERE payment_id=$1 ORDER BY order_id FOR UPDATE',[paymentId]);
      if(rows.length!==orderIds.length||holds.length!==rows.length||rows.some((o,i)=>holds[i].order_id!==o.id||holds[i].method!==method||Number(holds[i].amount)!==Number(o.totalAmount))||
        rows.reduce((sum,o)=>sum+Math.round(Number(o.totalAmount)*100),0)!==Math.round(amount*100))
        throw Error('Payment reservation mismatch. Manual review '+paymentId);
      if(succeeded){
        if(rows.some(o=>[OrderStatus.PAID,OrderStatus.CANCEL].includes(o.status)))throw Error('Terminal order. Check refund '+paymentId);
        await this.assertNoPendingOrderCancellation(m,orderIds);
        for(const o of rows){o.status=OrderStatus.PAID;o.paymentMethod=method as PaymentMethod;o.paidAt=new Date(event.occurredAt);}
        await m.save(Order,rows);
        await m.query('SELECT id FROM tables WHERE id=$1 FOR UPDATE',[tableId]);
        await this.freeTableIfAllPaid(tableId,m);
      }
      await m.query('INSERT INTO checkout_results(payment_id,event_id,succeeded,order_ids) VALUES($1,$2,$3,$4)',[paymentId,event.eventId,succeeded,orderIds]);
      await m.query('DELETE FROM checkout_reservations WHERE payment_id=$1',[paymentId]);
      return succeeded?rows:[];
    });
    for(const order of updated)this.emitOrderStatusChanged(order);
  }
  private async freeTableIfAllPaid(tableId: number, manager: EntityManager): Promise<void> {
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


    const [pendingPayment]=await manager.query('SELECT 1 FROM checkout_reservations WHERE order_id=ANY($1) LIMIT 1',[orderIds]);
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
