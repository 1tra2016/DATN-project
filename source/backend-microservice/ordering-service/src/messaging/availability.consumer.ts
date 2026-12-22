import { failed, messageSpan } from './trace.js';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { setTimeout as wait } from 'node:timers/promises';
import type { Channel, AmqpConnectionManager } from 'amqp-connection-manager';
import type { ConsumeMessage } from 'amqplib';
import { RealtimeService } from '../modules/realtime/realtime.service.js';
import { eventType, queue, type AvailabilityEvent } from './availability.contract.js';
import { broker, declare } from './broker.js';

export function decode(content: Buffer): AvailabilityEvent {
  const e = JSON.parse(content.toString('utf8'));
  if (e?.version !== 1 || e.eventType !== eventType) throw Error('Unsupported event type/version');
  if (
    typeof e.eventId !== 'string' ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(e.eventId) ||
    typeof e.occurredAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(e.occurredAt) ||
    !Number.isFinite(Date.parse(e.occurredAt)) ||
    !Number.isSafeInteger(e.data?.itemId) ||
    e.data.itemId <= 0 ||
    e.data.itemId > 2147483647 ||
    !Number.isSafeInteger(e.data.itemVersion) ||
    e.data.itemVersion <= 0 ||
    typeof e.data.isRemain !== 'boolean'
  )
    throw Error('Invalid availability payload');
  return e;
}
@Injectable()
export class AvailabilityConsumer implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AvailabilityConsumer.name);
  private connection: AmqpConnectionManager;
  private stopped = false;
  constructor(
    private readonly db: DataSource,
    private readonly realtime: RealtimeService,
  ) {}
  onApplicationBootstrap() {
    this.connection = broker();
    const wrapper = this.connection.createChannel({
      confirm: false,
      setup: async (ch) => {
        let closed = false;
        ch.once('close', () => {
          closed = true;
          if (!this.stopped) this.recoverChannel();
        });
        await declare(ch);
        await ch.prefetch(8);
        await ch.consume(
          queue,
          (message: ConsumeMessage | null) => {
            if (!message) {
              if (!this.stopped) this.recoverChannel();
              return;
            }
            void this.consume(ch, message, () => closed || this.stopped).catch((err: Error) => {
              this.logger.warn('Delivery interrupted: ' + err.message);
              if (!closed && !this.stopped) this.recoverChannel();
            });
          },
          { noAck: false },
        );
      },
    });
    wrapper.on('error', (err: Error) => {
      this.logger.error(err.message);
      this.recoverChannel();
    });
  }
  private recovery?: NodeJS.Timeout;
  private recoverChannel() {
    // The channel closes BEFORE its parent connection. Give the manager
    // time to handle transport loss. Only reset a still-live orphan channel.
    if (this.stopped || this.recovery) return;
    const original = this.connection.connection;
    this.recovery = setTimeout(() => {
      this.recovery = undefined;
      if (!this.stopped && original && this.connection.connection === original) this.connection.reconnect();
    }, 1500);
  }
  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.recovery);
    await this.connection.close();
  }
  async consume(ch: Channel, msg: ConsumeMessage, closed = () => false) {
    return messageSpan('process', queue, msg.properties?.messageId ?? 'unknown', msg.properties?.headers,
      () => this.deliver(ch, msg, closed));
  }
  private async deliver(ch: Channel, msg: ConsumeMessage, closed: () => boolean) {
    let event: AvailabilityEvent;
    try {
      event = decode(msg.content);
    } catch (err) {
      this.logger.error('DLQ invalid message: ' + (err instanceof SyntaxError ? 'Invalid JSON' : (err as Error).message));
      failed();
      ch.nack(msg, false, false);
      return;
    }
    // Keep this delivery unacked during short retries. Other prefetch slots
    // continue independently. A channel loss delegates redelivery to RabbitMQ.
    for (const delay of [0, 250, 1000, 4000]) {
      if (delay) await wait(delay);
      if (closed()) return;
      try {
        await this.apply(event);
      } catch (error) {
        this.logger.warn(event.eventId + ' processing failed: ' + (error as Error).message);
        continue;
      }
      if (!closed()) ch.ack(msg);
      return;
    }
    failed();
    this.logger.error('DLQ retries exhausted: ' + event.eventId);
    if (!closed()) ch.nack(msg, false, false);
  }
  async apply(event: AvailabilityEvent) {
    const { itemId, itemVersion, isRemain } = event.data;
    await this.db.transaction(async (manager) => {
      await manager.query("SET LOCAL statement_timeout='3s'");
      const inserted = await manager.query(
        'INSERT INTO processed_events(event_id,event_type) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING event_id',
        [event.eventId, event.eventType],
      );
      if (!inserted.length) return;
      const advanced = await manager.query(
        `INSERT INTO item_availability(item_id,version,is_remain) VALUES($1,$2,$3)
      ON CONFLICT(item_id) DO UPDATE SET version=EXCLUDED.version,is_remain=EXCLUDED.is_remain
      WHERE item_availability.version < EXCLUDED.version RETURNING item_id`,
        [itemId, itemVersion, isRemain],
      );
      // Emit while holding the item lock. A synchronous error rolls back both
      // writes. A crash between emit and commit can still duplicate a notification.
      if (advanced.length) this.realtime.emit('menu:item-availability-changed', { itemId, isRemain });
    });
  }
}
