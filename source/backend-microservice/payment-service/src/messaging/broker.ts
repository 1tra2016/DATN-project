import { Logger } from '@nestjs/common';
import { connect, type Channel } from 'amqp-connection-manager';
import { exchange, queue, routingKey, review, failure, deadExchange, deadQueue, queueArgs } from './payment.contract.js';

export function broker() {
  const { RABBITMQ_USER: username, RABBITMQ_PASSWORD: password } = process.env;
  if (!username || !password) throw Error('Missing RabbitMQ credentials. Run npm run broker:init.');
  const manager = connect(
    [{ hostname: process.env.RABBITMQ_HOST || '127.0.0.1', port: Number(process.env.RABBITMQ_PORT || 5672), username, password, heartbeat: 10 }],
    { reconnectTimeInSeconds: 3, connectionOptions: { timeout: 5000 } },
  );
  manager.on('connectFailed', ({ err }) => Logger.warn('Broker unavailable: ' + err.message, 'AMQP'));
  manager.on('disconnect', () => Logger.warn('Broker disconnected', 'AMQP'));
  manager.on('connect', () => Logger.log('Broker connected', 'AMQP'));
  return manager;
}

// Both processes can start first. A publish must have a durable destination
// even before the first consumer has ever connected.
export async function declare(ch: Channel) {
  await ch.assertExchange(exchange, 'topic', { durable: true });
  await ch.assertExchange(deadExchange, 'direct', { durable: true });
  await ch.assertQueue(deadQueue, { durable: true, arguments: { 'x-queue-type': 'quorum' } });
  await ch.bindQueue(deadQueue, deadExchange, queue);
  await ch.assertQueue(queue, { durable: true, arguments: queueArgs });
  await ch.bindQueue(queue, exchange, routingKey);
  const reviews = 'payment.reviews.v1';
  await ch.assertQueue(reviews, { durable: true, arguments: { 'x-queue-type': 'quorum' } });
  await ch.bindQueue(reviews, exchange, review+'.v1');
  await ch.bindQueue(queue, exchange, failure+'.v1');
}
