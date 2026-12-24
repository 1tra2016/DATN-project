import { Column, Entity, PrimaryColumn, JoinColumn, ManyToOne, type Relation } from 'typeorm';
import { PaymentTransaction } from './payment-transaction.entity.js';

@Entity('payment_attempts')
export class PaymentAttempt {
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  @Column({ type: 'uuid', name: 'payment_id' })
  paymentId: string;

  @Column({ type: 'text' })
  provider: 'VNPAY' | 'STRIPE' | 'CASH' | 'TRANSFER';

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount: string;

  @Column({ type: 'text', name: 'gateway_transaction_no', nullable: true })
  gatewayTransactionNo: string | null;

  @Column({ type: 'text', default: 'PENDING' })
  status: 'PENDING' | 'SUCCESS' | 'CANCELLED' | 'FAILED' | 'EXPIRED';

  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt: Date;

  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', name: 'paid_at', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'timestamptz', name: 'confirmed_at', nullable: true })
  confirmedAt: Date | null;

  @Column({ type: 'text', name: 'failure_reason', nullable: true })
  failureReason: string | null;

  @Column({ type: 'text', name: 'exception_type', nullable: true })
  exceptionType: string | null;

  @Column({ type: 'text', name: 'review_status', default: 'NONE' })
  reviewStatus: 'NONE' | 'REQUIRES_REVIEW' | 'RESOLVED';

  @Column({ type: 'text', nullable: true })
  resolution: string | null;

  @Column({ type: 'timestamptz', name: 'resolved_at', nullable: true })
  resolvedAt: Date | null;

  @ManyToOne(() => PaymentTransaction, { nullable: false })
  @JoinColumn({ name: 'payment_id' })
  payment?: Relation<PaymentTransaction>;
}
