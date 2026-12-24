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
  TableStatus,
} from '@common/enums.js';
import { Order } from './entities/order.entity.js';
import { OrderCancellation } from './entities/order-cancellation.entity.js';
import { OrderCancellationDecision } from './dtos/decide-order-cancellation.dto.js';
import { Table } from '@modules/tables/table.entity.js';
import { TableService } from '@modules/tables/table.service.js';
import { CatalogClient } from './catalog.client.js';
import type { IOrderRepository } from './repositories/order.repository.interface.js';
import type { IRealtimeService } from '@modules/realtime/realtime.service.interface.js';

// ────────────────────────────────────────────────────────────
//  Test Helpers: create mock objects
// ────────────────────────────────────────────────────────────

/** Creates a mock Table entity. */
function makeTable(overrides: Partial<Table> = {}): Table {
  const t = new Table();
  t.id = 1;
  t.tableCode = 'TB23U6A8QK';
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
    ...overrides,
  };
}

/** Creates a mock Order entity. */
function makeOrder(overrides: Partial<Order> = {}): Order {
  const o = new Order();
  o.id = 1;
  o.tableId = 1;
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
  let itemsService: jest.Mocked<CatalogClient>;
  let realtimeService: jest.Mocked<IRealtimeService>;
  let dataSource: jest.Mocked<DataSource>;
  let mockManager: jest.Mocked<EntityManager>;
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
 query:jest.fn().mockResolvedValue([]),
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
      findByTableCode: jest.fn(),
      create: jest.fn(),
      findAll: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    } as unknown as jest.Mocked<TableService>;

    itemsService = {
      findById: jest.fn(),
      findByIds: jest.fn(),
    } as unknown as jest.Mocked<CatalogClient>;

    realtimeService = {
      emit: jest.fn(),
      emitToRoom: jest.fn(),
    } as jest.Mocked<IRealtimeService>;

    dataSource = {
      // transaction runs the callback with our mock manager
      transaction: jest.fn().mockImplementation((cb) => cb(mockManager)),
      getRepository: jest.fn(),
    } as unknown as jest.Mocked<DataSource>;

    orderCancellationRepository = {
      find: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<Repository<OrderCancellation>>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: ORDER_REPO_TOKEN, useValue: orderRepo },
        { provide: TableService, useValue: tableService },
        { provide: CatalogClient, useValue: itemsService },
        { provide: REALTIME_SERVICE_TOKEN, useValue: realtimeService },
        { provide: DataSource, useValue: dataSource },
        {
          provide: getRepositoryToken(OrderCancellation),
          useValue: orderCancellationRepository,
        },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
  });

  describe('findCustomerActiveOrdersByTableCode', () => {
    it('returns active orders with item details for an occupied table', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      const orders = [makeOrder()];
      tableService.findByTableCode.mockResolvedValue(table);
      orderRepo.findActiveOrdersWithItemsByTableId.mockResolvedValue(orders);

      await expect(service.findCustomerActiveOrdersByTableCode(table.tableCode)).resolves.toBe(orders);
      expect(orderRepo.findActiveOrdersWithItemsByTableId).toHaveBeenCalledWith(table.id);
    });

    it('returns no orders and skips the order query for a non-occupied table', async () => {
      const table = makeTable({ status: TableStatus.AVAILABLE });
      tableService.findByTableCode.mockResolvedValue(table);

      await expect(service.findCustomerActiveOrdersByTableCode(table.tableCode)).resolves.toEqual([]);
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

      tableService.findByTableCode.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([item as any]);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(Object.assign(data ?? _entity, { id: 1 })),
      );

      const result = await service.createOrder({
        tableCode: 'TB23U6A8QK',
        items: [{ itemId: 1, quantity: 2 }],
      });

      // Order was created with correct values
      expect(result.tableId).toBe(1);
      expect(result.status).toBe(OrderStatus.NEW);
      expect(result.trackingCode).toBeDefined();
      expect(result.totalAmount).toBe(60000); // 30000 × 2
      expect(result.orderItems[0]).toEqual(expect.objectContaining({
        itemId: 1,
        itemName: 'Black Coffee',
        priceAtOrder: 30000,
      }));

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
      tableService.findByTableCode.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([]); // item not found

      await expect(
        service.createOrder({
          tableCode: 'TB23U6A8QK',
          items: [{ itemId: 999, quantity: 1 }],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException for out-of-stock items', async () => {
      const table = makeTable();
      const item = makeItem({ isRemain: false, name: 'Cappuccino' });

      tableService.findByTableCode.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([item as any]);

      await expect(
        service.createOrder({
          tableCode: 'TB23U6A8QK',
          items: [{ itemId: 1, quantity: 1 }],
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createOrder({
          tableCode: 'TB23U6A8QK',
          items: [{ itemId: 1, quantity: 1 }],
        }),
      ).rejects.toThrow('out of stock');
    });

    it('rejects the entire cart if one item was permanently deleted', async () => {
      const table = makeTable();
      const item = makeItem({ id: 1 });

      tableService.findByTableCode.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([item as any]);

      await expect(
        service.createOrder({
          tableCode: 'TB23U6A8QK',
          items: [{ itemId: 1, quantity: 1 }, { itemId: 2, quantity: 1 }],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should generate a unique tracking code', async () => {
      const table = makeTable();
      const item = makeItem();

      tableService.findByTableCode.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([item as any]);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(Object.assign(data ?? _entity, { id: 1 })),
      );

      const order1 = await service.createOrder({
        tableCode: 'TB23U6A8QK',
        items: [{ itemId: 1, quantity: 1 }],
      });

      // Reset table availability for second order
      table.status = TableStatus.AVAILABLE;

      const order2 = await service.createOrder({
        tableCode: 'TB23U6A8QK',
        items: [{ itemId: 1, quantity: 1 }],
      });

      expect(order1.trackingCode).not.toBe(order2.trackingCode);
    });

    it('should not change table availability if table is already occupied', async () => {
      const table = makeTable({ status: TableStatus.OCCUPIED });
      const item = makeItem();

      tableService.findByTableCode.mockResolvedValue(table);
      itemsService.findByIds.mockResolvedValue([item as any]);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(Object.assign(data ?? _entity, { id: 2 })),
      );

      await service.createOrder({
        tableCode: 'TB23U6A8QK',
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
      tableService.findByTableCode.mockResolvedValue(table);

      await expect(
        service.createOrder({
          tableCode: 'TB23U6A8QK',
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
      mockManager.findOne.mockResolvedValue(order);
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
      mockManager.findOne.mockResolvedValue(order);
      mockManager.save.mockImplementation((_entity, data) =>
        Promise.resolve(data ?? _entity),
      );

      const result = await service.updateStatus(1, {
        status: OrderStatus.SERVED,
      });

      expect(result.status).toBe(OrderStatus.SERVED);
    });

    it('should reject direct SERVED to PAID even with a payment method', async () => {
      const order = makeOrder({ status: OrderStatus.SERVED });
      orderRepo.findById.mockResolvedValue(order);

      await expect(
        service.updateStatus(1, { ...{ paymentMethod: PaymentMethod.CASH }, status: OrderStatus.PAID }),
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
      mockManager.findOne.mockResolvedValue(order);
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
      mockManager.findOne.mockResolvedValue(order);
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

});
