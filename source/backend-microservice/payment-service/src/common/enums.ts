export enum Role {
  OWNER = 'OWNER',
  STAFF = 'STAFF',
}

export enum OrderStatus {
  NEW = 'NEW',
  PREPARING = 'PREPARING',
  SERVED = 'SERVED',
  PAID = 'PAID',
  CANCEL = 'CANCEL',
}

export enum PaymentMethod {
  CASH = 'CASH',
  TRANSFER = 'TRANSFER',
  VNPAY = 'VNPAY',
  STRIPE = 'STRIPE',
}

export enum TableStatus {
  AVAILABLE = 'AVAILABLE',
  CLOSED = 'CLOSED',
  OCCUPIED = 'OCCUPIED',
}

export enum PaymentProvider {
  VNPAY = 'VNPAY',
  STRIPE = 'STRIPE',
}

export enum PaymentStatus {
  EXPIRED = 'EXPIRED',
  CANCELLED = 'CANCELLED',
  SUPERSEDED = 'SUPERSEDED',
  SUCCEEDED_LATE = 'SUCCEEDED_LATE',
  PENDING = 'PENDING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
}

export enum OrderCancellationStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  DIRECT = 'DIRECT',
}