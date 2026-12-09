jest.mock('nanoid', () => {
  let count = 0;
  return {
    customAlphabet: () => () => `ABCDEFGH_${count++}`,
  };
});


import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { getRepositoryToken } from '@nestjs/typeorm';

import { OrdersService } from './orders.service.js';
import { ORDER_REPO_TOKEN, REALTIME_SERVICE_TOKEN } from '@common/constants.js';
import {
  OrderStatus,
  OrderCancellationStatus,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  TableStatus,
} from '@common/enums.js';
import { Order } from './entities/order.entity.js';
import { PaymentTransaction } from './entities/payment-transaction.entity.js';
import { OrderCancellation } from './entities/order-cancellation.entity.js';
import { OrderCancellationDecision } from './dtos/decide-order-cancellation.dto.js';
import { Table } from '@modules/tables/table.entity.js';
import { TableService } from '@modules/tables/table.service.js';
import { ItemsService } from '@modules/items/item.service.js';
import type { IOrderRepository } from './repositories/order.repository.interface.js';
import type { IRealtimeService } from '@modules/realtime/realtime.service.interface.js';
import { VnpayService } from 'nestjs-vnpay';
import { ConfigService } from '@nestjs/config';
import { StripePaymentService } from './stripe-payment.service.js';
import type Stripe from 'stripe';

// ────────────────────────────────────────────────────────────
//  Test Helpers: create mock objects
// ────────────────────────────────────────────────────────────

/** Creates a mock Table entity. */
function makeTable(overrides: Partial<Table> = {}): Table {
  const t = new Table();
  t.id = 'table-uuid-1';
  t.name = 'Bàn 01';
  t.capacity = 4;
  t.status = TableStatus.AVAILABLE;
  return Object.assign(t, overrides);
}

/** Creates a mock Item with price and stock. */
function makeItem(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    name: 'Black Coffee',
    price: 30000,
    isRemain: true,
    deletedAt: null,
    ...overrides,
  };
}

/** Creates a mock Order entity. */
function makeOrder(overrides: Partial<Order> = {}): Order {
  const o = new Order();
  o.id = 1;
  o.tableId = 'table-uuid-1';
  o.trackingCode = 'tracking-uuid-1';
  o.status = OrderStatus.NEW;
  o.totalAmount = 60000;
  o.paymentMethod = null;
  o.cancelReason = null;
  o.paidAt = null;
  o.orderItems = [];
  return Object.assign(o, overrides);
}

// ────────────────────────────────────────────────────────────
//  Test Suite
// ────────────────────────────────────────────────────────────

describe('OrdersService', () => {
  let service: OrdersService;
  let orderRepo: jest.Mocked<IOrderRepository>;
  let tableService: jest.Mocked<TableService>;
  let itemsService: jest.Mocked<ItemsService>;
  let realtimeService: jest.Mocked<IRealtimeService>;
  let dataSource: jest.Mocked<DataSource>;
  let mockManager: jest.Mocked<EntityManager>;
  let vnpayService: jest.Mocked<VnpayService>;
  let configService: jest.Mocked<ConfigService>;
  let stripePaymentService: jest.Mocked<StripePaymentService>;
  let orderCancellationRepository: jest.Mocked<Repository<OrderCancellation>>;

  beforeEach(async () => {
    const queryBuilder = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
      getMany: jest.fn().mockResolvedValue([]),
      getCount: jest.fn().mockResolvedValue(0),
    };

    // Create mock EntityManager used inside transaction callbacks
    mockManager = {
      save: jest.fn().mockImplementation((_entity, data) => Promise.resolve(data)),
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn().mockImplementation((_entity, data) =>
        Object.assign(new OrderCancellation(), data),
      ),
      count: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    } as unknown as jest.Mocked<EntityManager>;

    // Create mocks for all dependencies
    orderRepo = {
      findById: jest.fn(),
      findAll: jest.fn(),
      findWithOptions: jest.fn(),
      save: jest.fn(),
      saveMany: jest.fn(),
      delete: jest.fn(),
      softDelete: jest.fn(),
      exists: jest.fn(),
      findByTrackingCode: jest.fn(),
      findPaginated: jest.fn(),
      findActiveOrdersByTableId: jest.fn(),
      findActiveOrdersWithItemsByTableId: jest.fn(),
      countActiveOrdersByTableId: jest.fn(),
    };

    tableService = {
      findById: jest.fn(),
      create: jest.fn(),
      findAll: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    } as unknown as jest.Mocked<TableService>;

    itemsService = {
      findById: jest.fn(),
      findByIds: jest.fn(),
    } as unknown as jest.Mocked<ItemsService>;

    realtimeService = {
      emit: jest.fn(),
      emitToRoom: jest.fn(),
    } as jest.Mocked<IRealtimeService>;

    dataSource = {
      // transaction runs the callback with our mock manager
      transaction: jest.fn().mockImplementation((cb) => cb(mockManager)),
      getRepository: jest.fn(),
    } as unknown as jest.Mocked<DataSource>;

    vnpayService = {
      getBankList: jest.fn(),
      buildPaymentUrl: jest.fn(),
      verifyIpnCall: jest.fn().mockResolvedValue({ isVerified: true }),
      verifyReturnUrl: jest.fn().mockResolvedValue({ isVerified: true }),
    } as unknown as jest.Mocked<VnpayService>;

    configService = {
      getOrThrow: jest.fn(),
    } as unknown as jest.Mocked<ConfigService>;

    stripePaymentService = {
      isConfigured: jest.fn().mockReturnValue(false),
      assertConfigured: jest.fn(),
      createCheckoutSession: jest.fn(),
      retrieveCheckoutSession: jest.fn(),
      constructWebhookEvent: jest.fn(),
    } as unknown as jest.Mocked<StripePaymentService>;

    orderCancellationRepository = {
      find: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<Repository<OrderCancellation>>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: ORDER_REPO_TOKEN, useValue: orderRepo },
        { provide: TableService, useValue: tableService },
        { provide: ItemsService, useValue: itemsService },
        { provide: REALTIME_SERVICE_TOKEN, useValue: realtimeService },
        { provide: DataSource, useValue: dataSource },
        { provide: VnpayService, useValue: vnpayService },
        { provide: ConfigService, useValue: configService },
        { provide: StripePaymentService, useValue: stripePaymentService },
        {
          provide: getRepositoryToken(OrderCancellation),
          useValue: orderCancellationRepository,
        },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
  });

  describe('findCustomerActiveOrdersByTableId', () => {
    it('returns active orders with item details for an occupied table', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      const orders = [makeOrder()];
      tableService.findById.mockResolvedValue(table);
      orderRepo.findActiveOrdersWithItemsByTableId.mockResolvedValue(orders);

      await expect(service.findCustomerActiveOrdersByTableId(table.id)).resolves.toBe(orders);
      expect(orderRepo.findActiveOrdersWithItemsByTableId).toHaveBeenCalledWith(table.id);
    });

    it('returns no orders and skips the order query for a non-occupied table', async () => {
      const table = makeTable({ status: TableStatus.AVAILABLE });
      tableService.findById.mockResolvedValue(table);

      await expect(service.findCustomerActiveOrdersByTableId(table.id)).resolves.toEqual([]);
      expect(orderRepo.findActiveOrdersWithItemsByTableId).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────
  //  createOrder
  // ──────────────────────────────────────────────────────────

  describe('createOrder', () => {
    it('should create an order successfully', async () => {
      const table = makeTable({ status: TableStatus.AVAILABLE });
      const item = makeItem();

      tableService.findById.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([item as any]);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(Object.assign(data ?? _entity, { id: 1 })),
      );

      const result = await service.createOrder({
        tableId: 'table-uuid-1',
        items: [{ itemId: 1, quantity: 2 }],
      });

      // Order was created with correct values
      expect(result.tableId).toBe('table-uuid-1');
      expect(result.status).toBe(OrderStatus.NEW);
      expect(result.trackingCode).toBeDefined();
      expect(result.totalAmount).toBe(60000); // 30000 × 2

      // Table marked as occupied
      expect(table.status).toBe(TableStatus.OCCUPIED);

      // Realtime event emitted to staff
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'order:new',
        expect.objectContaining({ status: OrderStatus.NEW }),
      );
    });

    it('should throw NotFoundException if any of the items do not exist', async () => {
      const table = makeTable();
      tableService.findById.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([]); // item not found

      await expect(
        service.createOrder({
          tableId: 'table-uuid-1',
          items: [{ itemId: 999, quantity: 1 }],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException for out-of-stock items', async () => {
      const table = makeTable();
      const item = makeItem({ isRemain: false, name: 'Cappuccino' });

      tableService.findById.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([item as any]);

      await expect(
        service.createOrder({
          tableId: 'table-uuid-1',
          items: [{ itemId: 1, quantity: 1 }],
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createOrder({
          tableId: 'table-uuid-1',
          items: [{ itemId: 1, quantity: 1 }],
        }),
      ).rejects.toThrow('out of stock');
    });

    it('should throw BadRequestException for soft-deleted items', async () => {
      const table = makeTable();
      const item = makeItem({ deletedAt: new Date(), name: 'Old Latte' });

      tableService.findById.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([item as any]);

      await expect(
        service.createOrder({
          tableId: 'table-uuid-1',
          items: [{ itemId: 1, quantity: 1 }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should generate a unique tracking code', async () => {
      const table = makeTable();
      const item = makeItem();

      tableService.findById.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([item as any]);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(Object.assign(data ?? _entity, { id: 1 })),
      );

      const order1 = await service.createOrder({
        tableId: 'table-uuid-1',
        items: [{ itemId: 1, quantity: 1 }],
      });

      // Reset table availability for second order
      table.status = TableStatus.AVAILABLE;

      const order2 = await service.createOrder({
        tableId: 'table-uuid-1',
        items: [{ itemId: 1, quantity: 1 }],
      });

      expect(order1.trackingCode).not.toBe(order2.trackingCode);
    });

    it('should not change table availability if table is already occupied', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      const item = makeItem();

      tableService.findById.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([item as any]);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(Object.assign(data ?? _entity, { id: 2 })),
      );

      await service.createOrder({
        tableId: 'table-uuid-1',
        items: [{ itemId: 1, quantity: 1 }],
      });

      // Table was already occupied → save for table should NOT be called
      // (only Order save call, not Table)
      const tableSaveCalls = mockManager.save.mock.calls.filter(
        (call) => call[0] !== Order,
      );
      expect(tableSaveCalls.length).toBe(0);
    });

    it('should throw BadRequestException if the table is closed', async () => {
      const table = makeTable({ status: TableStatus.CLOSED });
      tableService.findById.mockResolvedValue(table);

      await expect(
        service.createOrder({
          tableId: 'table-uuid-1',
          items: [{ itemId: 1, quantity: 1 }],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ──────────────────────────────────────────────────────────
  //  trackOrder
  // ──────────────────────────────────────────────────────────

  describe('trackOrder', () => {
    it('should return order by tracking code', async () => {
      const order = makeOrder();
      orderRepo.findByTrackingCode.mockResolvedValue(order);

      const result = await service.trackOrder('tracking-uuid-1');
      expect(result).toBe(order);
    });

    it('should throw NotFoundException for invalid tracking code', async () => {
      orderRepo.findByTrackingCode.mockResolvedValue(null);

      await expect(service.trackOrder('invalid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────
  //  updateStatus — State Machine
  // ──────────────────────────────────────────────────────────

  describe('updateStatus', () => {
    it('should allow valid transition NEW → PREPARING', async () => {
      const order = makeOrder({ status: OrderStatus.NEW });
      orderRepo.findById.mockResolvedValue(order);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      const result = await service.updateStatus(1, {
        status: OrderStatus.PREPARING,
      });

      expect(result.status).toBe(OrderStatus.PREPARING);
    });

    it('should allow valid transition PREPARING → SERVED', async () => {
      const order = makeOrder({ status: OrderStatus.PREPARING });
      orderRepo.findById.mockResolvedValue(order);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      const result = await service.updateStatus(1, {
        status: OrderStatus.SERVED,
      });

      expect(result.status).toBe(OrderStatus.SERVED);
    });

    it('should allow SERVED → PAID and set paidAt + paymentMethod', async () => {
      const order = makeOrder({ status: OrderStatus.SERVED });
      const table = makeTable({ status: TableStatus.OCCUPIED });

      orderRepo.findById.mockResolvedValue(order);
      mockManager.count.mockResolvedValue(0);
      mockManager.findOne
        .mockResolvedValueOnce(order)
        .mockResolvedValueOnce(table);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      const result = await service.updateStatus(1, {
        status: OrderStatus.PAID,
        paymentMethod: PaymentMethod.CASH,
      });

      expect(result.status).toBe(OrderStatus.PAID);
      expect(result.paymentMethod).toBe(PaymentMethod.CASH);
      expect(result.paidAt).toBeInstanceOf(Date);
    });

    it('should reject PAID without paymentMethod', async () => {
      const order = makeOrder({ status: OrderStatus.SERVED });
      orderRepo.findById.mockResolvedValue(order);

      await expect(
        service.updateStatus(1, { status: OrderStatus.PAID }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject invalid transition SERVED → NEW', async () => {
      const order = makeOrder({ status: OrderStatus.SERVED });
      orderRepo.findById.mockResolvedValue(order);

      await expect(
        service.updateStatus(1, { status: OrderStatus.NEW }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.updateStatus(1, { status: OrderStatus.NEW }),
      ).rejects.toThrow('Cannot transition');
    });

    it('should reject any transition from PAID (terminal state)', async () => {
      const order = makeOrder({ status: OrderStatus.PAID });
      orderRepo.findById.mockResolvedValue(order);

      await expect(
        service.updateStatus(1, { status: OrderStatus.PREPARING }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject any transition from CANCEL (terminal state)', async () => {
      const order = makeOrder({ status: OrderStatus.CANCEL });
      orderRepo.findById.mockResolvedValue(order);

      await expect(
        service.updateStatus(1, { status: OrderStatus.NEW }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should save cancel reason when cancelling', async () => {
      const order = makeOrder({ status: OrderStatus.NEW });
      orderRepo.findById.mockResolvedValue(order);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );
      mockManager.findOne.mockResolvedValueOnce(order);

      const result = await service.updateStatus(1, {
        status: OrderStatus.CANCEL,
        cancelReason: 'Customer left',
      }, { id: 8, fullName: 'Cashier One' });

      expect(result.status).toBe(OrderStatus.CANCEL);
      expect(result.cancelReason).toBe('Customer left');
      expect(mockManager.save).toHaveBeenCalledWith(
        OrderCancellation,
        expect.objectContaining({
          status: OrderCancellationStatus.DIRECT,
          reason: 'Customer left',
          requestedByUserId: 8,
          requestedByName: 'Cashier One',
          decidedByUserId: 8,
          decidedAt: expect.any(Date),
        }),
      );
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'order:cancelled',
        expect.objectContaining({
          orderId: order.id,
          trackingCode: order.trackingCode,
          reason: 'Customer left',
          cancelledByName: 'Cashier One',
          cancellationMode: 'DIRECT',
          previousStatus: OrderStatus.NEW,
        }),
      );
    });

    it('should emit order:status-changed to room and broadcast', async () => {
      const order = makeOrder({ status: OrderStatus.NEW });
      orderRepo.findById.mockResolvedValue(order);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      await service.updateStatus(1, { status: OrderStatus.PREPARING });

      expect(realtimeService.emitToRoom).toHaveBeenCalledWith(
        `order:track:${order.trackingCode}`,
        'order:status-changed',
        expect.objectContaining({ orderId: 1, status: OrderStatus.PREPARING }),
      );
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'order:status-changed',
        expect.objectContaining({ orderId: 1 }),
      );
    });
  });

  describe('order cancellation requests', () => {
    const actor = { id: 17, fullName: 'Kitchen Staff' };

    it('records requester and reason, then emits a realtime request event', async () => {
      const order = makeOrder({ id: 7, status: OrderStatus.PREPARING });
      mockManager.findOne
        .mockResolvedValueOnce(order)
        .mockResolvedValueOnce(null);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      const request = await service.createOrderCancellationRequest(
        order.id,
        { reason: 'Món bị đổ trong lúc chế biến' },
        actor,
      );

      expect(request).toMatchObject({
        orderId: order.id,
        status: OrderCancellationStatus.PENDING,
        reason: 'Món bị đổ trong lúc chế biến',
        requestedByUserId: actor.id,
        requestedByName: actor.fullName,
      });
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'order:cancellation-requested',
        expect.objectContaining({ orderId: order.id, status: 'PENDING' }),
      );
    });

    it('does not allow cancellation requests for paid orders', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeOrder({ id: 7, status: OrderStatus.PAID }),
      );

      await expect(
        service.createOrderCancellationRequest(
          7,
          { reason: 'Khách đổi ý' },
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockManager.save).not.toHaveBeenCalled();
    });

    it('approves a pending request, cancels the order, and emits both events', async () => {
      const order = makeOrder({ id: 7, status: OrderStatus.PREPARING });
      const request = Object.assign(new OrderCancellation(), {
        id: 4,
        orderId: order.id,
        order,
        status: OrderCancellationStatus.PENDING,
        reason: 'Món bị đổ trong lúc chế biến',
        requestedByUserId: 17,
        requestedByName: 'Kitchen Staff',
        decidedByUserId: null,
        decidedByName: null,
        decisionReason: null,
        decidedAt: null,
      });
      mockManager.findOne
        .mockResolvedValueOnce(request)
        .mockResolvedValueOnce(order);
      mockManager.count.mockResolvedValue(1);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      const resolved = await service.decideOrderCancellationRequest(
        order.id,
        request.id,
        { decision: OrderCancellationDecision.APPROVE },
        actor,
      );

      expect(resolved.status).toBe(OrderCancellationStatus.APPROVED);
      expect(resolved.decidedByUserId).toBe(actor.id);
      expect(resolved.decidedAt).toBeInstanceOf(Date);
      expect(order.status).toBe(OrderStatus.CANCEL);
      expect(order.cancelReason).toBe(request.reason);
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'order:status-changed',
        expect.objectContaining({ orderId: order.id, status: OrderStatus.CANCEL }),
      );
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'order:cancellation-resolved',
        expect.objectContaining({
          id: request.id,
          status: OrderCancellationStatus.APPROVED,
        }),
      );
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'order:cancelled',
        expect.objectContaining({
          orderId: order.id,
          trackingCode: order.trackingCode,
          reason: request.reason,
          cancelledByName: actor.fullName,
          cancellationMode: 'REQUEST_APPROVED',
          previousStatus: OrderStatus.PREPARING,
        }),
      );
    });

    it('requires a decision reason when rejecting a cancellation request', async () => {
      await expect(
        service.decideOrderCancellationRequest(
          7,
          4,
          { decision: OrderCancellationDecision.REJECT },
          { id: 22, fullName: 'Cashier Staff' },
        ),
      ).rejects.toThrow(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('does not cancel a paid order through cashier direct cancellation', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeOrder({ id: 7, status: OrderStatus.PAID }),
      );

      await expect(
        service.updateStatus(
          7,
          {
            status: OrderStatus.CANCEL,
            cancelReason: 'Khách đổi ý',
          },
          { id: 22, fullName: 'Cashier Staff' },
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockManager.save).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────
  //  Table availability toggling
  // ──────────────────────────────────────────────────────────

  describe('table availability', () => {
    it('should free table when last order is paid', async () => {
      const order = makeOrder({ status: OrderStatus.SERVED });
      const table = makeTable({ status: TableStatus.OCCUPIED });

      orderRepo.findById.mockResolvedValue(order);
      mockManager.count.mockResolvedValue(0);
      mockManager.findOne
        .mockResolvedValueOnce(order)
        .mockResolvedValueOnce(table);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      await service.updateStatus(1, {
        status: OrderStatus.PAID,
        paymentMethod: PaymentMethod.TRANSFER,
      });

      // Table should be freed
      expect(table.status).toBe(TableStatus.AVAILABLE);
    });

    it('should NOT free table when other active orders remain', async () => {
      const order = makeOrder({ status: OrderStatus.SERVED });
      const table = makeTable({ status: TableStatus.OCCUPIED });

      orderRepo.findById.mockResolvedValue(order);
      // There is still 1 other active order
      mockManager.count.mockResolvedValue(1);
      mockManager.findOne.mockResolvedValueOnce(order);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      await service.updateStatus(1, {
        status: OrderStatus.PAID,
        paymentMethod: PaymentMethod.CASH,
      });

      // Table should NOT be freed (stays occupied)
      expect(table.status).toBe(TableStatus.OCCUPIED);
    });
  });

  // ──────────────────────────────────────────────────────────
  //  checkoutTable
  // ──────────────────────────────────────────────────────────

  describe('checkoutTable', () => {
    it('should bulk pay all active orders and free table', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      const orders = [
        makeOrder({ id: 1, status: OrderStatus.NEW, trackingCode: 'tc-1' }),
        makeOrder({ id: 2, status: OrderStatus.SERVED, trackingCode: 'tc-2' }),
      ];

      tableService.findById.mockResolvedValue(table);
      orderRepo.findActiveOrdersByTableId.mockResolvedValue(orders);
      mockManager.find.mockResolvedValue(orders);
      mockManager.findOne.mockResolvedValue(table);
      mockManager.count.mockResolvedValue(0);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      const result = await service.checkoutTable('table-uuid-1', {
        paymentMethod: PaymentMethod.CASH,
      });

      // All orders should be PAID
      for (const order of result) {
        expect(order.status).toBe(OrderStatus.PAID);
        expect(order.paymentMethod).toBe(PaymentMethod.CASH);
        expect(order.paidAt).toBeInstanceOf(Date);
      }

      // Table should be freed
      expect(table.status).toBe(TableStatus.AVAILABLE);

      // Events emitted for each order
      expect(
        realtimeService.emit.mock.calls.filter(
          ([event]) => event === 'order:status-changed',
        ),
      ).toHaveLength(2);
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'table:status-changed',
        expect.objectContaining({ tableId: table.id }),
      );
      expect(realtimeService.emitToRoom).toHaveBeenCalledTimes(2);
    });

    it('should throw BadRequestException when no active orders exist', async () => {
      const table = makeTable();
      tableService.findById.mockResolvedValue(table);
      orderRepo.findActiveOrdersByTableId.mockResolvedValue([]);

      await expect(
        service.checkoutTable('table-uuid-1', {
          paymentMethod: PaymentMethod.CASH,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ──────────────────────────────────────────────────────────
  //  checkoutOrders
  // ──────────────────────────────────────────────────────────

  describe('checkoutOrders', () => {
    it('should check out specific orders and free the table if no active orders remain', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      const orders = [
        makeOrder({ id: 1, status: OrderStatus.NEW, trackingCode: 'tc-1' }),
        makeOrder({ id: 2, status: OrderStatus.SERVED, trackingCode: 'tc-2' }),
      ];

      tableService.findById.mockResolvedValue(table);
      orderRepo.findWithOptions.mockResolvedValue(orders);
      mockManager.find.mockResolvedValue(orders);
      mockManager.findOne.mockResolvedValue(table);
      mockManager.count.mockResolvedValue(0); // no active orders left
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      const result = await service.checkoutOrders({
        tableId: 'table-uuid-1',
        orderIds: [1, 2],
        paymentMethod: PaymentMethod.CASH,
      });

      expect(result).toHaveLength(2);
      for (const order of result) {
        expect(order.status).toBe(OrderStatus.PAID);
        expect(order.paymentMethod).toBe(PaymentMethod.CASH);
        expect(order.paidAt).toBeInstanceOf(Date);
      }

      expect(table.status).toBe(TableStatus.AVAILABLE);

      expect(
        realtimeService.emit.mock.calls.filter(
          ([event]) => event === 'order:status-changed',
        ),
      ).toHaveLength(2);
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'table:status-changed',
        expect.objectContaining({ tableId: table.id }),
      );
      expect(realtimeService.emitToRoom).toHaveBeenCalledTimes(2);
    });

    it('should check out specific orders and NOT free the table if other active orders remain', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      const ordersToPay = [
        makeOrder({ id: 1, status: OrderStatus.NEW, trackingCode: 'tc-1' }),
      ];

      tableService.findById.mockResolvedValue(table);
      orderRepo.findWithOptions.mockResolvedValue(ordersToPay);
      mockManager.find.mockResolvedValue(ordersToPay);
      mockManager.findOne.mockResolvedValue(table);
      mockManager.count.mockResolvedValue(1); // 1 active order remains
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      const result = await service.checkoutOrders({
        tableId: 'table-uuid-1',
        orderIds: [1],
        paymentMethod: PaymentMethod.TRANSFER,
      });

      expect(result).toHaveLength(1);
      expect(result[0].status).toBe(OrderStatus.PAID);
      expect(result[0].paymentMethod).toBe(PaymentMethod.TRANSFER);
      expect(table.status).toBe(TableStatus.OCCUPIED); // stays occupied
    });

    it('should throw NotFoundException if one or more orders are not found', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      tableService.findById.mockResolvedValue(table);
      orderRepo.findWithOptions.mockResolvedValue([
        makeOrder({ id: 1 }),
      ]); // only returned 1 order instead of 2

      await expect(
        service.checkoutOrders({
          tableId: 'table-uuid-1',
          orderIds: [1, 2],
          paymentMethod: PaymentMethod.CASH,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if one or more orders belong to a different table', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      tableService.findById.mockResolvedValue(table);
      orderRepo.findWithOptions.mockResolvedValue([
        makeOrder({ id: 1, tableId: 'table-uuid-1' }),
        makeOrder({ id: 2, tableId: 'other-table-uuid' }),
      ]);

      await expect(
        service.checkoutOrders({
          tableId: 'table-uuid-1',
          orderIds: [1, 2],
          paymentMethod: PaymentMethod.CASH,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if one or more orders are already paid or cancelled', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      tableService.findById.mockResolvedValue(table);
      orderRepo.findWithOptions.mockResolvedValue([
        makeOrder({ id: 1, status: OrderStatus.PAID }),
      ]);

      await expect(
        service.checkoutOrders({
          tableId: 'table-uuid-1',
          orderIds: [1],
          paymentMethod: PaymentMethod.CASH,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ──────────────────────────────────────────────────────────
  //  findAll & findById
  // ──────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('should return paginated orders', async () => {
      const orders = [makeOrder()];
      orderRepo.findPaginated.mockResolvedValue([orders, 1]);

      const result = await service.findAll({ page: 1, limit: 20 });

      expect(result.items).toEqual(orders);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
    });

    it('should forward search and dateFilter parameters to orderRepository', async () => {
      const orders = [makeOrder()];
      orderRepo.findPaginated.mockResolvedValue([orders, 1]);

      const query = { page: 1, limit: 20, search: 'OD123', dateFilter: 'today' as const };
      await service.findAll(query);

      expect(orderRepo.findPaginated).toHaveBeenCalledWith(query);
    });
  });


  describe('findById', () => {
    it('should return the order', async () => {
      const order = makeOrder();
      orderRepo.findById.mockResolvedValue(order);

      const result = await service.findById(1);
      expect(result).toBe(order);
    });

    it('should throw NotFoundException when order not found', async () => {
      orderRepo.findById.mockResolvedValue(null);

      await expect(service.findById(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('findOrderDetailById', () => {
    it('returns cancellation reason and staff names for a cancelled order', async () => {
      const order = makeOrder({
        status: OrderStatus.CANCEL,
        cancelReason: 'Khách đổi ý',
      });
      orderRepo.findById.mockResolvedValue(order);
      orderCancellationRepository.find.mockResolvedValue([
        Object.assign(new OrderCancellation(), {
          id: 2,
          orderId: order.id,
          status: OrderCancellationStatus.APPROVED,
          reason: 'Yêu cầu từ bếp',
          requestedByName: 'Nhân viên bếp',
          decidedByName: 'Nhân viên thu ngân',
        }),
      ]);

      const result = await service.findOrderDetailById(order.id);

      expect(result.cancellationDetails).toEqual({
        reason: 'Yêu cầu từ bếp',
        requestedByName: 'Nhân viên bếp',
        decidedByName: 'Nhân viên thu ngân',
      });
    });

    it('falls back to the order reason and marks missing legacy audit names as null', async () => {
      const order = makeOrder({
        status: OrderStatus.CANCEL,
        cancelReason: 'Lý do đã lưu trên đơn',
      });
      orderRepo.findById.mockResolvedValue(order);
      orderCancellationRepository.find.mockResolvedValue([]);

      const result = await service.findOrderDetailById(order.id);

      expect(result.cancellationDetails).toEqual({
        reason: 'Lý do đã lưu trên đơn',
        requestedByName: null,
        decidedByName: null,
      });
    });

    it('does not query cancellation records for an order that is not cancelled', async () => {
      const order = makeOrder();
      orderRepo.findById.mockResolvedValue(order);

      const result = await service.findOrderDetailById(order.id);

      expect(result.cancellationDetails).toBeNull();
      expect(orderCancellationRepository.find).not.toHaveBeenCalled();
    });
  });

  describe('customer payment', () => {
    it('lists Stripe only when its server configuration is available', () => {
      expect(service.listCustomerPaymentMethods()).toEqual([
        expect.objectContaining({ id: PaymentProvider.VNPAY }),
      ]);

      stripePaymentService.isConfigured.mockReturnValue(true);
      expect(service.listCustomerPaymentMethods()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: PaymentProvider.STRIPE }),
        ]),
      );
    });

    it('creates a provider transaction for selected served orders using the server total', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      const orders = [
        makeOrder({
          id: 11,
          trackingCode: 'track-11',
          status: OrderStatus.SERVED,
          totalAmount: 12500,
        }),
        makeOrder({
          id: 12,
          trackingCode: 'track-12',
          status: OrderStatus.SERVED,
          totalAmount: 27500,
        }),
      ];
      tableService.findById.mockResolvedValue(table);
      mockManager.find.mockResolvedValue(orders);
      configService.getOrThrow.mockReturnValue('http://localhost:5173');
      vnpayService.buildPaymentUrl.mockReturnValue('https://vnpay.example/pay');

      const result = await service.createCustomerPayment(
        {
          tableId: table.id,
          trackingCodes: ['track-11', 'track-12'],
          provider: PaymentProvider.VNPAY,
        },
        '127.0.0.1',
      );

      expect(result).toMatchObject({
        provider: PaymentProvider.VNPAY,
        amount: 40000,
        orderCount: 2,
        paymentUrl: 'https://vnpay.example/pay',
      });
      expect(vnpayService.buildPaymentUrl).toHaveBeenCalledWith(
        expect.objectContaining({
          vnp_Amount: 40000,
          vnp_ExpireDate: expect.any(Number),
          vnp_ReturnUrl: expect.stringContaining(
            `tableId=${encodeURIComponent(table.id)}`,
          ),
        }),
      );
      expect(mockManager.save).toHaveBeenCalledWith(
        PaymentTransaction,
        expect.objectContaining({
          provider: PaymentProvider.VNPAY,
          status: PaymentStatus.PENDING,
          amount: 40000,
          tableId: table.id,
          orders,
        }),
      );
    });

    it('creates a Stripe Checkout session from the server-calculated total', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      const orders = [
        makeOrder({
          id: 21,
          trackingCode: 'track-21',
          status: OrderStatus.SERVED,
          totalAmount: 12500,
        }),
        makeOrder({
          id: 22,
          trackingCode: 'track-22',
          status: OrderStatus.SERVED,
          totalAmount: 27500,
        }),
      ];
      const update = jest.fn().mockResolvedValue({ affected: 1 });
      dataSource.getRepository.mockReturnValue({ update } as never);
      tableService.findById.mockResolvedValue(table);
      mockManager.find.mockResolvedValue(orders);
      stripePaymentService.isConfigured.mockReturnValue(true);
      stripePaymentService.createCheckoutSession.mockResolvedValue({
        id: 'cs_test_123',
        url: 'https://checkout.stripe.test/session',
        expires_at: 1893456000,
      } as Stripe.Checkout.Session);

      const result = await service.createCustomerPayment(
        {
          tableId: table.id,
          trackingCodes: ['track-21', 'track-22'],
          provider: PaymentProvider.STRIPE,
        },
        '127.0.0.1',
      );

      expect(stripePaymentService.assertConfigured).toHaveBeenCalled();
      expect(stripePaymentService.createCheckoutSession).toHaveBeenCalledWith(
        expect.any(String),
        table.id,
        2,
        40000,
        'customer',
      );
      expect(result).toMatchObject({
        provider: PaymentProvider.STRIPE,
        amount: 40000,
        orderCount: 2,
        paymentUrl: 'https://checkout.stripe.test/session',
      });
      expect(update).toHaveBeenCalledWith(
        result.reference,
        {
          gatewayTransactionNo: 'cs_test_123',
          expiresAt: new Date(1893456000 * 1000),
        },
      );
    });

    it('marks Stripe orders paid only from a completed paid Checkout session', async () => {
      const payment = Object.assign(new PaymentTransaction(), {
        id: '11111111-1111-4111-8111-111111111111',
        provider: PaymentProvider.STRIPE,
        status: PaymentStatus.PENDING,
        tableId: 'table-uuid-1',
        amount: 50000,
        gatewayTransactionNo: 'cs_test_123',
      });
      const order = makeOrder({
        id: 21,
        tableId: payment.tableId,
        status: OrderStatus.SERVED,
        totalAmount: payment.amount,
      });
      const session = {
        id: payment.gatewayTransactionNo,
        client_reference_id: payment.id,
        metadata: { paymentId: payment.id, tableId: payment.tableId },
        status: 'complete',
        payment_status: 'paid',
        currency: 'vnd',
        amount_total: payment.amount,
      } as Stripe.Checkout.Session;
      const event = {
        type: 'checkout.session.completed',
        data: { object: session },
      } as Stripe.Event;

      mockManager.findOne.mockResolvedValue(payment);
      mockManager.createQueryBuilder.mockReturnValue({
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([order]),
      } as never);
      stripePaymentService.constructWebhookEvent.mockReturnValue(event);

      await service.handleStripeWebhook(Buffer.from('{}'), 'signature');

      expect(payment.status).toBe(PaymentStatus.SUCCESS);
      expect(order.status).toBe(OrderStatus.PAID);
      expect(order.paymentMethod).toBe(PaymentMethod.STRIPE);
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'order:status-changed',
        expect.objectContaining({ status: OrderStatus.PAID }),
      );
    });

    it('rejects selected orders that have not been served', async () => {
      tableService.findById.mockResolvedValue(
        makeTable({ status: TableStatus.OCCUPIED }),
      );
      mockManager.find.mockResolvedValue([
        makeOrder({ trackingCode: 'track-11', status: OrderStatus.PREPARING }),
      ]);

      await expect(
        service.createCustomerPayment(
          {
            tableId: 'table-uuid-1',
            trackingCodes: ['track-11'],
            provider: PaymentProvider.VNPAY,
          },
          '127.0.0.1',
        ),
      ).rejects.toThrow(BadRequestException);

      expect(vnpayService.buildPaymentUrl).not.toHaveBeenCalled();
      expect(mockManager.save).not.toHaveBeenCalled();
    });

    it('rejects a second online payment while a selected order has a pending transaction', async () => {
      tableService.findById.mockResolvedValue(
        makeTable({ status: TableStatus.OCCUPIED }),
      );
      mockManager.find.mockResolvedValue([
        makeOrder({ trackingCode: 'track-11', status: OrderStatus.SERVED }),
      ]);
      mockManager.createQueryBuilder.mockReturnValue({
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(new PaymentTransaction()),
      } as never);

      await expect(
        service.createCustomerPayment(
          {
            tableId: 'table-uuid-1',
            trackingCodes: ['track-11'],
            provider: PaymentProvider.VNPAY,
          },
          '127.0.0.1',
        ),
      ).rejects.toThrow(ConflictException);

      expect(vnpayService.buildPaymentUrl).not.toHaveBeenCalled();
      expect(mockManager.save).not.toHaveBeenCalled();
    });

    it('does not process a VNPay return with an invalid signature', async () => {
      vnpayService.verifyReturnUrl.mockResolvedValue({
        isVerified: false,
      } as never);

      await expect(
        service.handleVnpayReturn({
          vnp_TxnRef: '11111111-1111-4111-8111-111111111111',
        }),
      ).resolves.toEqual({
        isSuccess: false,
        message: 'Invalid signature',
      });

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('marks a verified transaction paid once and returns success idempotently', async () => {
      const payment = Object.assign(new PaymentTransaction(), {
        id: '11111111-1111-4111-8111-111111111111',
        provider: PaymentProvider.VNPAY,
        status: PaymentStatus.PENDING,
        tableId: 'table-uuid-1',
        amount: 50000,
        expiresAt: new Date(Date.now() + 60_000),
      });
      const order = makeOrder({
        id: 21,
        status: OrderStatus.SERVED,
        totalAmount: 50000,
      });
      const queryBuilders = [
        {
          innerJoin: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          setLock: jest.fn().mockReturnThis(),
          getMany: jest.fn().mockResolvedValue([order]),
        },
        {
          innerJoin: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getCount: jest.fn().mockResolvedValue(1),
        },
      ];
      mockManager.createQueryBuilder.mockImplementation(
        () => queryBuilders.shift() as never,
      );
      mockManager.findOne.mockImplementation(
        () => Promise.resolve(payment) as never,
      );
      mockManager.count.mockResolvedValue(1);
      vnpayService.verifyReturnUrl.mockResolvedValue({
        isVerified: true,
      } as never);

      const query = {
        vnp_TxnRef: payment.id,
        vnp_Amount: '5000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
        vnp_TransactionNo: 'gateway-transaction-1',
      };

      const firstResult = await service.handleVnpayReturn(query);
      const duplicateResult = await service.handleVnpayReturn(query);

      expect(firstResult.isSuccess).toBe(true);
      expect(duplicateResult.isSuccess).toBe(true);
      expect(order.status).toBe(OrderStatus.PAID);
      expect(order.paymentMethod).toBe(PaymentMethod.VNPAY);
      expect(payment.status).toBe(PaymentStatus.SUCCESS);
      expect(payment.gatewayTransactionNo).toBe('gateway-transaction-1');
      expect(realtimeService.emit).toHaveBeenCalledTimes(1);
    });
  });

  // ──────────────────────────────────────────────────────────
  //  handleVnpayIpn
  // ──────────────────────────────────────────────────────────

  describe('handleVnpayIpn', () => {
    it('should process successful payment, free table, and emit events', async () => {
      const order = makeOrder({ id: 100, status: OrderStatus.SERVED, totalAmount: 50000 });
      const table = makeTable({ status: TableStatus.OCCUPIED });

      mockManager.findOne
        .mockResolvedValueOnce(order)
        .mockResolvedValueOnce(table);
      mockManager.count.mockResolvedValue(0); // table is free after this
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      const query = {
        vnp_TxnRef: '100',
        vnp_Amount: '5000000', // 50000 * 100
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      };

      const result = await service.handleVnpayIpn(query);

      expect(result).toEqual({ RspCode: '00', Message: 'Confirm Success' });
      expect(vnpayService.verifyIpnCall).toHaveBeenCalledWith(query);
      expect(order.status).toBe(OrderStatus.PAID);
      expect(order.paymentMethod).toBe(PaymentMethod.TRANSFER);
      expect(table.status).toBe(TableStatus.AVAILABLE);

      expect(realtimeService.emitToRoom).toHaveBeenCalledWith(
        `order:track:${order.trackingCode}`,
        'order:status-changed',
        expect.objectContaining({ orderId: 100, status: OrderStatus.PAID }),
      );
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'order:status-changed',
        expect.objectContaining({ orderId: 100 }),
      );
      expect(realtimeService.emit).toHaveBeenCalledWith(
        'table:status-changed',
        expect.objectContaining({ tableId: table.id, status: TableStatus.AVAILABLE }),
      );
    });

    it('should reject invalid amount', async () => {
      const order = makeOrder({ id: 100, status: OrderStatus.SERVED, totalAmount: 50000 });
      mockManager.findOne.mockResolvedValue(order);

      const query = {
        vnp_TxnRef: '100',
        vnp_Amount: '4000000', // wrong amount
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      };

      const result = await service.handleVnpayIpn(query);
      expect(result.RspCode).toBe('04');
      expect(result.Message).toBe('Invalid amount');
    });

    it('should reject non-served status', async () => {
      const order = makeOrder({ id: 100, status: OrderStatus.PREPARING, totalAmount: 50000 });
      mockManager.findOne.mockResolvedValue(order);

      const query = {
        vnp_TxnRef: '100',
        vnp_Amount: '5000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      };

      const result = await service.handleVnpayIpn(query);
      expect(result.RspCode).toBe('02');
      expect(result.Message).toBe('Order status invalid');
    });

    it('rejects an IPN with an invalid signature', async () => {
      const query = {
        vnp_TxnRef: '100',
        vnp_Amount: '5000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      };
      vnpayService.verifyIpnCall.mockResolvedValue({
        isVerified: false,
      } as never);

      await expect(service.handleVnpayIpn(query)).resolves.toEqual({
        RspCode: '97',
        Message: 'Fail checksum',
      });
      expect(mockManager.findOne).not.toHaveBeenCalled();
    });
  });
});
