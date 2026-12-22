import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';
import { TableStatus } from '@common/enums.js';

@Entity('tables')
@Index('UQ_tables_table_code', ['tableCode'], { unique: true })
export class Table {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'table_code', type: 'varchar', length: 10 })
  tableCode: string;

  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @Column({ type: 'int', nullable: false })
  capacity: number;

  @Column({
    type: 'enum',
    enum: TableStatus,
    default: TableStatus.AVAILABLE,
  })
  status: TableStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}

