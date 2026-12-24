import { Check, Column, Entity, Index, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { PaymentAttempt } from './payment-attempt.entity.js';

@Check('amount > 0')
@Check("status IN ('REFUND_PENDING', 'REFUND_FAILED', 'REFUNDED')")
@Index('payment_refunds_attempt_id_unique', ['attemptId'], { unique: true })
@Entity('payment_refunds')
export class PaymentRefund {
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  @Column({ name: 'attempt_id', type: 'uuid' })
  attemptId: string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount: string;

  @Column({ type: 'text' })
  status: 'REFUND_PENDING' | 'REFUND_FAILED' | 'REFUNDED';

  @Column({ type: 'varchar', nullable: true, length: 255 })
  reason: string | null;

  @Column({ type: 'varchar', nullable: true, length: 100 })
  reference: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt: Date;

  @OneToOne(() => PaymentAttempt, { nullable: false })
  @JoinColumn({ name: 'attempt_id' })
  attempt?: PaymentAttempt;
}
