export type OrderStatus = 'NEW' | 'PREPARING' | 'SERVED' | 'PAID' | 'CANCEL';
export type OrderCancellationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DIRECT';
export type PaymentMethod = 'CASH' | 'TRANSFER' | 'VNPAY' | 'STRIPE';
export type CashierPaymentOption = 'CASH' | 'VNPAY' | 'STRIPE';

export interface OrderItem {
  name: string;
  quantity: number;
  note?: string;
  /** Unit price at order time (mapped from backend `priceAtOrder`). */
  price?: number;
  /** Alias of `price` — used in the 4-column payment table display. */
  unitPrice?: number;
}

export interface OrderCancellationDetails {
  reason: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
}

export interface Order {
  id: number;
  tableId: string;
  tableName: string;
  status: OrderStatus;
  items: OrderItem[];
  totalAmount: number;
  createdAt: string; // ISO string
  trackingCode: string;
  paymentMethod: PaymentMethod | null;
  paidAt: string | null; // ISO string, chỉ có giá trị khi status = PAID
  cancelReason: string | null; // chỉ có giá trị khi status = CANCEL
  cancellationDetails: OrderCancellationDetails | null;
}

export interface OrderCancellationRequest {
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
  requestedAt: string;
  decidedAt: string | null;
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  NEW: 'Mới',
  PREPARING: 'Đang chuẩn bị',
  SERVED: 'Đã phục vụ',
  PAID: 'Đã thanh toán',
  CANCEL: 'Đã hủy',
};

export const ORDER_STATUS_CLASS: Record<OrderStatus, string> = {
  NEW: 'bg-status-new text-status-new-foreground',
  PREPARING: 'bg-status-preparing text-status-preparing-foreground',
  SERVED: 'bg-status-served text-status-served-foreground',
  PAID: 'bg-status-paid text-status-paid-foreground',
  CANCEL: 'bg-status-cancel text-status-cancel-foreground',
};
