import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import type { PaymentEvent } from '../../../messaging/payment.contract.js';

@Check("status IN ('pending', 'published', 'parked')")
@Index('outbox_due', ['availableAt', 'createdAt'], { where: "status = 'pending'" })
@Index('payment_outbox_result', ['aggregateId'], {
  unique: true,
  where: "event_type <> 'payment.payment.requires_review'",
})
@Index('payment_outbox_review', ['aggregateId'], {
  unique: true,
  where: "event_type = 'payment.payment.requires_review'",
})
@Entity('payment_outbox_events')
export class PaymentOutboxEvent {
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  @Column({ name: 'event_type', type: 'text' })
  eventType: PaymentEvent['eventType'];

  @Column({ name: 'aggregate_id', type: 'uuid' })
  aggregateId: string;

  @Column({ type: 'jsonb' })
  payload: PaymentEvent;

  @Column({ type: 'text', default: 'pending' })
  status: 'pending' | 'published' | 'parked';

  @Column({ name: 'retry_count', type: 'integer', default: 0 })
  retryCount: number;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;

  @Column({ name: 'available_at', type: 'timestamptz', default: () => 'now()' })
  availableAt: Date;

  @Column({ name: 'checked_at', type: 'timestamptz', nullable: true })
  checkedAt: Date | null;

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt: Date | null;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  lastError: string | null;

  @Column({ name: 'trace_context', type: 'jsonb', nullable: true })
  traceContext: Record<string, string> | null;
}
