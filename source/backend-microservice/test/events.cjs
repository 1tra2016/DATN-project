const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');
const { execFileSync } = require('node:child_process');
const amqp = require('amqplib');
const { io } = require('socket.io-client');
const { exchange, queue, routingKey, deadQueue, eventType } = require('../ordering-service/dist/messaging/availability.contract.js');
const docker = (...args) =>
  execFileSync('docker', ['compose', '--env-file', 'test/.env', '-f', 'test/compose.yaml', ...args, 'rabbitmq'], {
    windowsHide: true,
    timeout: 100000,
    stdio: 'inherit',
  });
async function until(label, fn, ms = 22000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) {
      console.log('PASS', label);
      return;
    }
    await wait(150);
  }
  throw Error('Timeout: ' + label);
}
module.exports = async ({ env, headers, call, catalog, ordering, launch, children }) => {
  const count = async (db, sql, params = []) => Number((await db.query(sql, params)).rows[0].n);
  const published = () => count(catalog, "select count(*) n from outbox_events where status='published'");
  const seen = (id) => count(ordering, 'select count(*) n from processed_events where event_id=$1', [id]);
  const current = () => count(ordering, 'select coalesce(max(version),0) n from item_availability where item_id=1');
  const toggle = (isRemain, path = '/availability', status = 200) =>
    call(env.CATALOG_URL + '/api/items/1' + path, { isRemain }, headers, status, 'PATCH');
  let connection,
    ch,
    socket,
    offline = false;
  async function open() {
    connection = await amqp.connect({ hostname: '127.0.0.1', port: 35672, username: env.RABBITMQ_USER, password: env.RABBITMQ_PASSWORD });
    ch = await connection.createConfirmChannel();
  }
  const send = async (e) => {
    ch.publish(exchange, routingKey, Buffer.from(JSON.stringify(e)), { persistent: true, messageId: e.eventId });
    await ch.waitForConfirms();
  };
  const received = [];
  async function listen() {
    socket = io(env.ORDERING_URL + '/orders', { transports: ['websocket'], reconnection: false, timeout: 4000 });
    socket.on('menu:item-availability-changed', (p) => received.push(p));
    await once(socket, 'connect', { signal: AbortSignal.timeout(6000) });
  }
  try {
    await open();
    await listen();
    await until('consumer ready', async () => (await ch.checkQueue(queue)).consumerCount === 1);
    assert.equal((await ch.checkQueue(deadQueue)).messageCount, 0, 'Use a clean isolated broker');
    await catalog.query('ALTER TABLE outbox_events ADD CONSTRAINT test_rollback CHECK (false) NOT VALID');
    await toggle(false, '/availability', 500);
    assert.equal((await catalog.query('select is_remain from items where id=1')).rows[0].is_remain, true);
    assert.equal(await count(catalog, 'select count(*) n from outbox_events'), 0);
    await catalog.query('ALTER TABLE outbox_events DROP CONSTRAINT test_rollback');
    console.log('PASS rollback');
    await toggle(false);
    await until('publisher confirm and Socket.IO', async () => received.length === 1 && (await published()) === 1);
    assert.deepEqual(received[0], { itemId: 1, isRemain: false });
    const event = (await catalog.query('select payload from outbox_events')).rows[0].payload;
    assert.equal(event.data.itemVersion, 1);
    await toggle(false);
    assert.equal(await count(catalog, 'select count(*) n from outbox_events'), 1);
    await send(event);
    await send({ ...event, eventId: randomUUID() });
    await wait(500);
    assert.equal(received.length, 1);
    console.log('PASS duplicate event and unchanged state');
    socket.disconnect();
    const exit = once(children[2], 'exit');
    children[2].kill();
    await exit;
    await toggle(true, '');
    await until('Ordering offline, queued', async () => (await published()) === 2 && (await ch.checkQueue(queue)).messageCount === 1);
    await launch('ordering');
    await until('Ordering recovered', async () => (await current()) === 2);
    await listen();
    const stale = { ...event, eventId: randomUUID() };
    await send(stale);
    await until('stale acknowledged', () => seen(stale.eventId));
    assert.equal(await current(), 2);
    assert.equal(received.length, 1);
    await connection.close();
    connection = null;
    docker('stop');
    offline = true;
    await toggle(false);
    await wait(1000);
    assert.equal(await count(catalog, "select count(*) n from outbox_events where status='pending'"), 1);
    console.log('PASS RabbitMQ offline');
    docker('up', '-d', '--wait');
    offline = false;
    await open();
    await until('outbox drained after restart', async () => (await published()) === 3 && (await current()) === 3 && received.length === 2);
    const next = (version) => ({
      eventId: randomUUID(),
      eventType,
      version: 1,
      occurredAt: new Date().toISOString(),
      data: { itemId: 1, itemVersion: version, isRemain: true },
    });
    await ordering.query(`CREATE SEQUENCE test_failures;
 CREATE FUNCTION fail_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.version=4 AND nextval('test_failures')=1 OR NEW.version=5 THEN RAISE EXCEPTION 'test transient failure'; END IF;
 RETURN NEW; END $$;
 CREATE TRIGGER simulate_failure BEFORE INSERT ON item_availability FOR EACH ROW EXECUTE FUNCTION fail_event()`);
    const transient = next(4);
    await send(transient);
    await until('transient retry', async () => (await current()) === 4 && (await seen(transient.eventId)) === 1);
    assert.equal(await count(ordering, 'select last_value n from test_failures'), 2);
    await send({ ...next(5), version: 99 });
    await until('unsupported version DLQ', async () => (await ch.checkQueue(deadQueue)).messageCount === 1);
    const poison = next(5);
    await send(poison);
    await send({ ...next(1), data: { itemId: 2, isRemain: true, itemVersion: 1 } });
    await until('other items continue', () => count(ordering, 'select count(*) n from item_availability where item_id=2'), 4000);
    await until('retry budget exhausted DLQ', async () => (await ch.checkQueue(deadQueue)).messageCount === 2);
    assert.equal(await seen(poison.eventId), 0);
    await ordering.query('DROP TRIGGER simulate_failure ON item_availability');
    const invalid = await ch.get(deadQueue, { noAck: false });
    assert(invalid);
    assert.equal(JSON.parse(invalid.content).version, 99);
    ch.ack(invalid);
    await require('../scripts/replay.cjs')(
      { hostname: '127.0.0.1', port: 35672, username: env.RABBITMQ_USER, password: env.RABBITMQ_PASSWORD },
      poison.eventId,
    );
    await until('replayed DLQ', async () => (await current()) === 5);
    // Remove only the test binding to exercise mandatory returns and backoff.
    await ch.unbindQueue(queue, exchange, routingKey);
    try {
      await toggle(true);
      await until('unroutable publish not marked published', () =>
        count(catalog, "select count(*) n from outbox_events where status='pending' and retry_count>0 and published_at is null"),
      );
    } finally {
      await ch.bindQueue(queue, exchange, routingKey);
    }
    await until('publish retried after rebind', async () => (await published()) === 4);
    assert.equal(await current(), 5);
  } finally {
    socket?.disconnect();
    if (connection) await connection.close();
    if (offline) docker('up', '-d', '--wait');
  }
};
