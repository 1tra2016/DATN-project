import { Column, Entity, PrimaryColumn, JoinColumn, ManyToOne, type Relation } from 'typeorm';
import { PaymentAttempt } from './payment-attempt.entity.js';

@Entity('payment_transactions')
export class PaymentTransaction {
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  @Column({ type: 'integer', name: 'order_ids', array: true, default: '{}' })
  orderIds: number[];

  @Column({ type: 'integer', name: 'table_id', nullable: true })
  tableId: number | null;

  @Column({ type: 'varchar', name: 'table_code', nullable: true, length: 10 })
  tableCode: string | null;

  @Column({ type: 'numeric', nullable: true, precision: 12, scale: 2 })
  amount: string | null;

  @Column({ type: 'boolean', name: 'single_order', default: false })
  singleOrder: boolean;

  @Column({ type: 'text', default: 'PENDING' })
  status: 'PENDING' | 'SUCCESS' | 'CANCELLED' | 'FAILED' | 'EXPIRED';

  @Column({ type: 'uuid', name: 'successful_attempt_id', nullable: true })
  successfulAttemptId: string | null;

  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt: Date;

  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', name: 'release_at' })
  releaseAt: Date;

  @Column({ type: 'timestamptz', name: 'paid_at', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'timestamptz', name: 'updated_at', default: () => 'now()' })
  updatedAt: Date;

  @ManyToOne(() => PaymentAttempt, { nullable: true })
  @JoinColumn([
    { name: 'id', referencedColumnName: 'paymentId' },
    { name: 'successful_attempt_id', referencedColumnName: 'id' },
  ])
  successfulAttempt?: Relation<PaymentAttempt> | null;
}
