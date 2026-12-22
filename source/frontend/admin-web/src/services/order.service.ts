import { apiClient, apiWithToken } from '@/lib/api';
import type {
  Order,
  OrderCancellationDetails,
  OrderCancellationRequest,
  OrderItem,
  OrderStatus,
  PaymentMethod,
} from '@/types/order';

// ──────────────────────────────────────────────────────────────
// Backend response types
// ──────────────────────────────────────────────────────────────

/** Shape of a single order item as returned by the backend (TypeORM entity). */
interface BackendOrderItem {
  orderId: number;
  itemId: number;
  quantity: number;
  /** Price snapshot at order time — mapped to `price` / `unitPrice` on frontend. */
  priceAtOrder: number;
  note: string | null;
  /** Joined Item entity — contains the menu item's name. */
  item: { id: number; name: string; price: number };
}

/** Shape of a single order as returned by the backend (TypeORM entity). */
interface BackendOrder {
  id: number;
  tableId: number;
  trackingCode: string;
  status: OrderStatus;
  totalAmount: number;
  paymentMethod: string | null;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  cancellationDetails?: OrderCancellationDetails | null;
  /** Joined Table entity — contains the table's name. */
  table: { id: number; name: string };
  orderItems: BackendOrderItem[];
}

/**
 * Backend envelope for paginated responses.
 *
 * Example:
 * ```json
 * { "success": true, "data": { "items": [...], "page": 1, "limit": 100, "total": 5, "totalPages": 1 } }
 * ```
 */
interface PaginatedRes {
  success: boolean;
  data: {
    items: BackendOrder[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/** Backend envelope for non-paginated success responses. */
interface ApiRes<T> { success: boolean; data: T }

/**
 * Result of verifying a VNPay return callback (`GET /payments/vnpay-return`).
 *
 * The backend validates the VNPay signature, marks the order PAID on success,
 * and echoes back the order id + amount.
 */
export interface VnpayReturnResult {
  success: boolean;
  message: string;
  data?: { orderId?: number; orderCount?: number; amount: number };
}

export type OnlinePaymentProvider = 'VNPAY' | 'STRIPE';

export interface StaffPaymentResult {
  provider: OnlinePaymentProvider;
  reference: string;
  amount: number;
  orderCount: number;
  paymentUrl: string;
}

export interface StripeReturnResult {
  isSuccess: boolean;
  message?: string;
  data?: { orderCount?: number; amount: number };
}

export type OrderCancellationDecision = 'APPROVE' | 'REJECT';

// ──────────────────────────────────────────────────────────────
// Mapper: backend → frontend
// ──────────────────────────────────────────────────────────────

/**
 * Converts a single backend order entity into the frontend `Order` shape.
 *
 * Key differences:
 * ─ Backend uses `orderItems[].item.name` + `orderItems[].priceAtOrder`
 * ─ Frontend uses `items[].name` + `items[].price` + `items[].unitPrice`
 * ─ Backend has `table.name`; frontend uses `tableName` (flat string)
 */
function mapOrder(raw: BackendOrder): Order {
  const items: OrderItem[] = (raw.orderItems ?? []).map((oi) => ({
    name: oi.item?.name ?? 'Unknown',
    quantity: oi.quantity,
    price: Number(oi.priceAtOrder),
    unitPrice: Number(oi.priceAtOrder),
    note: oi.note ?? undefined,
  }));

  return {
    id: raw.id,
    tableId: raw.tableId,
    tableName: raw.table?.name ?? `Table ${raw.tableId}`,
    status: raw.status,
    items,
    totalAmount: Number(raw.totalAmount),
    createdAt: raw.createdAt,
    trackingCode: raw.trackingCode,
    paymentMethod: (raw.paymentMethod as PaymentMethod) ?? null,
    paidAt: raw.paidAt,
    cancelReason: raw.cancelReason,
    cancellationDetails:
      raw.status === 'CANCEL'
        ? {
            reason:
              raw.cancellationDetails?.reason?.trim() ||
              raw.cancelReason?.trim() ||
              null,
            requestedByName:
              raw.cancellationDetails?.requestedByName?.trim() || null,
            decidedByName:
              raw.cancellationDetails?.decidedByName?.trim() || null,
          }
        : null,
  };
}

// ──────────────────────────────────────────────────────────────
// Service
// ──────────────────────────────────────────────────────────────

export interface OrdersQuery {
  page?: number;
  limit?: number;
  status?: OrderStatus;
  search?: string;
  dateFilter?: 'all' | 'today' | 'week' | 'month';
  tableId?: string;
}

export interface OrdersPageResult {
  items: Order[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

type PendingCheckout = {
  reference: string;
  provider: OnlinePaymentProvider;
  amount: string;
  orderIds: number[];
};

async function withMethodChange<T>(
  token: string | null | undefined, tableId: number, orderIds: number[] | undefined,
  destination: string, submit: () => Promise<T>,
): Promise<T> {
  {
    const api = apiWithToken(token);
    const { data } = await api.get<ApiRes<PendingCheckout[]>>(`/payments/staff/pending/${tableId}`);
    const sessions = data.filter(s => !orderIds || s.orderIds.some(id => orderIds.includes(id)));
    if (!sessions.length) return submit();
    const direct = (destination === 'VNPAY' || destination === 'STRIPE') &&
      sessions.length === 1 && orderIds && sessions[0].orderIds.length === orderIds.length &&
      sessions[0].provider !== destination;
    const details = sessions.map(s =>
      `${s.provider} · ${Number(s.amount).toLocaleString('vi-VN')} đ · đơn ${s.orderIds.join(', ')}`,
    ).join('\n');
    const next = destination === 'CASH' ? 'tiền mặt' : destination === 'TRANSFER' ? 'chuyển khoản' : destination;
    if (!window.confirm(
      `Hủy toàn bộ các phiên sau để chuyển sang ${next}?\n${details}\nChỉ xác nhận khi khách chưa bị trừ tiền và đã đóng trang cũ. Không dùng lại liên kết VNPay cũ.`,
    )) throw new Error('Đã giữ nguyên phương thức thanh toán.');
    if (direct) {
      for (const session of sessions) {
        const result = await api.post<ApiRes<StaffPaymentResult>>(
          `/payments/staff/checkout/${encodeURIComponent(session.reference)}/change-method`,
          { provider: destination },
        );
        return result as unknown as T;
      }
      throw new Error('Không nhận được phiên thanh toán mới.');
    }
    for (const session of sessions) {
      const result = await api.post<ApiRes<{released: boolean}>>(
        `/payments/staff/checkout/${encodeURIComponent(session.reference)}/change-method`, {},
      );
      if (!result.data.released) throw new Error('Chưa giải phóng được đơn. Vui lòng kiểm tra lại.');
    }
    // A table-wide selection may have changed while checking the gateway.
    if (!orderIds) throw new Error('Đã hủy phiên cũ. Kiểm tra lại danh sách đơn và xác nhận thu tiền cả bàn.');
    return submit();
  }
}

export const orderService = {
  async getAvailableOnlinePaymentProviders(
    token?: string | null,
  ): Promise<OnlinePaymentProvider[]> {
    const res = await apiWithToken(token).get<ApiRes<{ id: string }[]>>(
      '/payments/customer/methods',
    );
    return res.data.flatMap(({ id }) =>
      id === 'VNPAY' || id === 'STRIPE' ? [id] : [],
    );
  },

  /**
   * Fetch orders for the kitchen board (only NEW and PREPARING).
   *
   * Uses high `limit` to grab all active orders in one request.
   * For a small restaurant this is more efficient than paginating.
   */
  async getKitchenOrders(token?: string | null): Promise<Order[]> {
    const res = await apiWithToken(token).get<PaginatedRes>(
      '/orders?limit=100',
    );
    return res.data.items
      .filter((o) => o.status === 'PREPARING')
      .map(mapOrder);
  },

  /**
   * Fetch orders for the cashier board (NEW, PREPARING, SERVED).
   *
   * Fetches all orders with a high limit, then filters out
   * terminal statuses (PAID, CANCEL) client-side.
   *
   * Why not pass `status=NEW,PREPARING,SERVED`?
   * → Backend `QueryOrdersDto` only accepts a single `OrderStatus` enum value.
   */
  async getCashierOrders(token?: string | null): Promise<Order[]> {
    const res = await apiWithToken(token).get<PaginatedRes>(
      '/orders?limit=100',
    );
    return res.data.items
      .filter((o) => ['NEW', 'PREPARING', 'SERVED'].includes(o.status))
      .map(mapOrder);
  },

  /**
   * Fetch một trang đơn hàng cho bảng lịch sử đơn (Owner, `(admin)/orders`).
   * Lọc/tìm kiếm/phân trang đều SERVER-SIDE (khác getCashierOrders/getKitchenOrders
   * vốn fetch-all-rồi-lọc-client vì chỉ cần orders đang hoạt động).
   */
  async getOrdersPage(q: OrdersQuery, token?: string | null): Promise<OrdersPageResult> {
    const p = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => { if (v !== undefined && v !== '') p.set(k, String(v)); });
    const res = await apiWithToken(token).get<PaginatedRes>(`/orders?${p}`);
    return { ...res.data, items: res.data.items.map(mapOrder) };
  },

  /**
   * Fetch a single order by ID.
   * Used when a WebSocket `order:new` event fires — we need the full order data.
   */
  async getOrderById(token: string | null | undefined, id: number): Promise<Order> {
    const res = await apiWithToken(token).get<ApiRes<BackendOrder>>(
      `/orders/${id}`,
    );
    return mapOrder(res.data);
  },

  async getPendingOrderCancellationRequests(
    token?: string | null,
  ): Promise<OrderCancellationRequest[]> {
    const res = await apiWithToken(token).get<
      ApiRes<OrderCancellationRequest[]>
    >('/orders/cancellation-requests/pending');
    return res.data;
  },

  async requestOrderCancellation(
    token: string | null | undefined,
    orderId: number,
    reason: string,
  ): Promise<OrderCancellationRequest> {
    const res = await apiWithToken(token).post<
      ApiRes<OrderCancellationRequest>
    >(`/orders/${orderId}/cancellation-requests`, { reason });
    return res.data;
  },

  async decideOrderCancellation(
    token: string | null | undefined,
    orderId: number,
    requestId: number,
    decision: OrderCancellationDecision,
    reason?: string,
  ): Promise<OrderCancellationRequest> {
    const res = await apiWithToken(token).post<
      ApiRes<OrderCancellationRequest>
    >(`/orders/${orderId}/cancellation-requests/${requestId}/decision`, {
      decision,
      reason,
    });
    return res.data;
  },

  /**
   * Update an order's status (state machine transition).
   *
   * Calls: `PATCH /orders/:id/status` with `{ status }`.
   * The backend validates the transition is allowed (e.g. NEW → PREPARING).
   */
  async updateStatus(
    token: string | null | undefined,
    id: number,
    status: OrderStatus,
  ): Promise<void> {
    await apiWithToken(token).patch(`/orders/${id}/status`, { status });
  },

  /**
   * Cancel an order by setting its status to CANCEL.
   *
   * Same endpoint as `updateStatus`, just with status = 'CANCEL'.
   */
  async cancelOrder(
    token: string | null | undefined,
    id: number,
    cancelReason?: string,
  ): Promise<void> {
    await apiWithToken(token).patch(`/orders/${id}/status`, {
      status: 'CANCEL',
      cancelReason,
    });
  },

  /**
   * Pay ALL active orders for a table at once (bulk checkout).
   *
   * Calls: `POST /payments/checkout-table/:tableId` with `{ paymentMethod }`.
   */
  async payTable(
    token: string | null | undefined,
    tableId: number,
    paymentMethod: 'CASH' | 'TRANSFER',
  ): Promise<void> {
    await withMethodChange(token, tableId, undefined, paymentMethod, () =>
      apiWithToken(token).post(`/payments/checkout-table/${tableId}`, { paymentMethod }),
    );
  },

  /**
   * Pay specific orders (split checkout).
   *
   * Calls: `POST /payments/checkout-orders` with `{ tableId, orderIds, paymentMethod }`.
   * Used for single-order payment in the orders tab and multi-select in the tables tab.
   */
  async payOrders(
    token: string | null | undefined,
    tableId: number,
    orderIds: number[],
    paymentMethod: 'CASH' | 'TRANSFER',
  ): Promise<void> {
    await withMethodChange(token, tableId, orderIds, paymentMethod, () =>
      apiWithToken(token).post('/payments/checkout-orders', { tableId, orderIds, paymentMethod }),
    );
  },

  /**
   * Create a VNPay payment for a SINGLE order (bank-transfer flow).
   *
   * Calls: `POST /payments/:id/pay` → signed VNPay payment-page URL (string).
   * The backend requires the order to be in `SERVED` status. The caller then
   * redirects the browser to this URL; VNPay sends the user back to the
   * `vnp_ReturnUrl` (our `/cashier/payment-return` page) once finished.
   *
   * ⚠️ Backend supports per-order VNPay only — there is no combined-table
   * VNPay endpoint, so this is used for single-order checkout exclusively.
   */
  async createVnpayPaymentUrl(
    token: string | null | undefined,
    orderId: number,
  ): Promise<string> {
    const res = await apiWithToken(token).post<ApiRes<string>>(
      `/payments/${orderId}/pay`,
    );
    return res.data;
  },

  /** Create a gateway session for one or more cashier-selected served orders. */
  async createStaffPayment(
    token: string | null | undefined,
    tableId: number,
    orderIds: number[],
    provider: OnlinePaymentProvider,
  ): Promise<StaffPaymentResult> {
    const res = await withMethodChange(token, tableId, orderIds, provider, () =>
      apiWithToken(token).post<ApiRes<StaffPaymentResult>>(
        '/payments/staff/checkout', { tableId, orderIds, provider },
      ),
    );
    return res.data;
  },

  /** Confirm the Stripe browser return with the backend, not query parameters. */
  async verifyStripeReturn(sessionId: string): Promise<StripeReturnResult> {
    const query = new URLSearchParams({ session_id: sessionId });
    const res = await apiClient.get<ApiRes<StripeReturnResult>>(
      `/payments/customer/stripe-return?${query}`,
    );
    return res.data;
  },

  /** Expire a cashier-canceled Stripe session so its orders can be retried. */
  async cancelStaffStripePayment(
    token: string | null | undefined,
    paymentId: string,
  ): Promise<StripeReturnResult> {
    const res = await apiWithToken(token).post<ApiRes<StripeReturnResult>>(
      `/payments/staff/checkout/${encodeURIComponent(paymentId)}/cancel`,
    );
    return res.data;
  },

  /**
   * Verify a VNPay return callback against the backend.
   *
   * Called from the `/cashier/payment-return` page with the raw VNPay query
   * string. The backend (`GET /payments/vnpay-return`) validates the signature,
   * marks the order PAID on success, and returns the result. Public endpoint —
   * no token required.
   *
   * @param query Raw query string from the return URL (without the leading `?`).
   */
  async verifyVnpayReturn(query: string): Promise<VnpayReturnResult> {
    return apiClient.get<VnpayReturnResult>(`/payments/vnpay-return?${query}`);
  },
};
