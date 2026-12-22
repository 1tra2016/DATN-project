import { carrier, messageSpan } from './trace.js';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AmqpConnectionManager, ChannelWrapper } from 'amqp-connection-manager';
import type { Message } from 'amqplib';
import { broker, declare } from './broker.js';
import { exchange, sign, type PaymentEvent } from './payment.contract.js';

export function backoff(attempt: number) {
  return Math.min(60, 2 ** attempt);
}
@Injectable()
export class OutboxPublisher implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OutboxPublisher.name);
  private connection: AmqpConnectionManager;
  private channel: ChannelWrapper;
  private ready = false;
  private stopped = false;
  private timer?: NodeJS.Timeout;
  private returned?: string;
  constructor(private readonly database: DataSource) {}
  onApplicationBootstrap() {
    this.connection = broker();
    this.connection.on('disconnect', () => {
      this.ready = false;
    });
    this.channel = this.connection.createChannel({
      confirm: true,
      publishTimeout: 5000,
      setup: async (ch) => {
        ch.once('close', () => {
          this.ready = false;
          if (!this.stopped) this.recoverChannel();
        });
        ch.on('return', (msg: Message) => {
          this.returned = msg.properties.messageId;
        });
        await declare(ch);
        this.ready = true;
      },
    });
    this.channel.on('error', (e: Error) => {
      this.logger.error(e.message);
      this.recoverChannel();
    });
    void this.poll();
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
    clearTimeout(this.timer);
    await this.connection.close();
  }
  private async poll() {
    let delay = 500;
    try {
      if (this.ready && (await this.publishOne())) delay = 0;
    } catch (err) {
      this.logger.error('Outbox: ' + (err as Error).message);
      delay = 3000;
    } finally {
      if (!this.stopped) this.timer = setTimeout(() => void this.poll(), delay);
    }
  }
  // One in-flight message per worker. The transaction owns the row lock until
  // the confirm (bounded by publishTimeout). Crashes leave it eligible again.
  async publishOne() {
    return this.database.transaction(async (manager) => {
      const [row] = await manager.query(
        "SELECT id,payload,retry_count,trace_context FROM payment_outbox_events WHERE status='pending' AND available_at<=now() ORDER BY available_at,created_at LIMIT 1 FOR UPDATE SKIP LOCKED",
      );
      if (!row) return false;
      const event: PaymentEvent = row.payload;
      try {
        this.returned = undefined;
        await messageSpan('publish', event.eventType + '.v1', row.id, row.trace_context, async () => {
        await this.channel.publish(exchange, event.eventType+'.v1', Buffer.from(JSON.stringify({...event,signature:sign(event)})), {
          headers: carrier(),
          mandatory: true,
          persistent: true,
          contentType: 'application/json',
          messageId: row.id,
          type: event.eventType,
        });
        // basic.return precedes the confirm for an unroutable mandatory publish.
        if (this.returned === row.id) throw Error('Unroutable event');
        });
      } catch (error) {
        const reason = (error as Error).message.slice(0, 300);
        this.logger.warn('Event ' + row.id + ' attempt ' + (row.retry_count + 1) + ': ' + reason);
        await manager.query(
          `UPDATE payment_outbox_events SET retry_count=retry_count+1,
      status=CASE WHEN retry_count+1>=12 THEN 'parked' ELSE 'pending' END,
      available_at=now()+$2*interval '1 second',last_error=$3 WHERE id=$1`,
          [row.id, backoff(row.retry_count), reason],
        );
        return true;
      }
      await manager.query("UPDATE payment_outbox_events SET status='published',published_at=now(),last_error=NULL WHERE id=$1", [row.id]);
      return true;
    });
  }
}
