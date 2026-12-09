import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { OrderCancellationStatus } from '@common/enums.js';
import { Order } from './order.entity.js';

@Entity('order_cancellations')
export class OrderCancellation {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'order_id', type: 'int' })
  orderId: number;

  @ManyToOne(() => Order, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @Column({ type: 'enum', enum: OrderCancellationStatus })
  status: OrderCancellationStatus;

  @Column({ type: 'varchar', length: 255 })
  reason: string;

  @Column({ name: 'requested_by_user_id', type: 'int' })
  requestedByUserId: number;

  @Column({ name: 'requested_by_name', type: 'varchar', length: 100 })
  requestedByName: string;

  @Column({ name: 'decided_by_user_id', type: 'int', nullable: true })
  decidedByUserId: number | null;

  @Column({ name: 'decided_by_name', type: 'varchar', length: 100, nullable: true })
  decidedByName: string | null;

  @Column({ name: 'decision_reason', type: 'varchar', length: 255, nullable: true })
  decisionReason: string | null;

  @CreateDateColumn({ name: 'requested_at', type: 'timestamp' })
  requestedAt: Date;

  @Column({ name: 'decided_at', type: 'timestamp', nullable: true })
  decidedAt: Date | null;
}
