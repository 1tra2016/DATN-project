import { failed, messageSpan } from './trace.js';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { setTimeout as wait } from 'node:timers/promises';
import type { Channel, AmqpConnectionManager } from 'amqp-connection-manager';
import type { ConsumeMessage } from 'amqplib';
import {OrdersService} from '../modules/orders/orders.service.js';
import {decode,queue,type PaymentEvent} from './payment.contract.js';
import {broker,declare} from './payment.broker.js';
@Injectable()
export class PaymentConsumer implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PaymentConsumer.name);
  private connection: AmqpConnectionManager;
  private stopped = false;
  constructor(
    
    private readonly orders: OrdersService,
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
    let event: PaymentEvent;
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
  async apply(event:PaymentEvent){await this.orders.applyPayment(event);}
}
