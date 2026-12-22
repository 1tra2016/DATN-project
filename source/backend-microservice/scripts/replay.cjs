// Explicit opt-in for the DLQ head. No purge, no automatic replay loop.
const { parseEnv } = require('node:util');
const fs = require('node:fs');
const amqp = require('amqplib');
const { decode } = require('../ordering-service/dist/messaging/availability.consumer.js');
const { exchange, routingKey, deadQueue } = require('../ordering-service/dist/messaging/availability.contract.js');

async function replay(settings, expectedId) {
  if (!expectedId) throw Error('Inspect the DLQ first and supply the expected eventId');
  const connection = await amqp.connect(settings, { timeout: 5000 });
  try {
    const ch = await connection.createConfirmChannel();
    const msg = await ch.get(deadQueue, { noAck: false });
    if (!msg) throw Error('DLQ empty');
    const event = decode(msg.content);
    if (event.eventId !== expectedId) throw Error('DLQ head differs from requested event. No message acknowledged.');
    let returned = false;
    ch.on('return', () => {
      returned = true;
    });
    ch.publish(exchange, routingKey, msg.content, {
      headers: Object.fromEntries(['traceparent','tracestate'].filter(k=>typeof msg.properties.headers?.[k]==='string').map(k=>[k,msg.properties.headers[k]])),
      messageId: event.eventId,
      type: event.eventType,
      persistent: true,
      mandatory: true,
      contentType: 'application/json',
    });
    await ch.waitForConfirms();
    if (returned) throw Error('Unroutable replay');
    ch.ack(msg);
    await ch.close();
    console.log('Replayed', event.eventId);
  } finally {
    await connection.close();
  }
}
module.exports = replay;
if (require.main === module) {
  const cfg = parseEnv(fs.readFileSync('.env', 'utf8'));
  replay(
    { hostname: cfg.RABBITMQ_HOST, port: Number(cfg.RABBITMQ_PORT), username: cfg.RABBITMQ_USER, password: cfg.RABBITMQ_PASSWORD },
    process.argv[2],
  ).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
