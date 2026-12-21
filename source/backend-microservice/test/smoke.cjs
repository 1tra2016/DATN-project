const { Client } = require('pg');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const fs = require('node:fs');
const { TEST_USER, TEST_PASSWORD } = require('node:util').parseEnv(fs.readFileSync('test/.env', 'utf8'));
if (!TEST_USER || !TEST_PASSWORD) throw Error('Missing isolated test configuration');
const children = [],
  clients = [];
async function db(database) {
  const c = new Client({ host: '127.0.0.1', port: 55937, user: 'ms_test', password: TEST_PASSWORD, database });
  await c.connect();
  clients.push(c);
  return c;
}
async function main() {
  const admin = await db('postgres');
  const env = {
    ...process.env,
    RABBITMQ_HOST: '127.0.0.1',
    RABBITMQ_PORT: '35672',
    RABBITMQ_USER: TEST_USER,
    RABBITMQ_PASSWORD: TEST_PASSWORD,
    LISTEN_HOST: '127.0.0.1',
    DB_HOST: '127.0.0.1',
    DB_PORT: '55937',
    DB_USER: 'ms_test',
    DB_PASS: TEST_PASSWORD,
    DB_SYNC: 'false',
    EXPORT_OPENAPI: 'true',
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: randomUUID(),
    JWT_REFRESH_SECRET: randomUUID(),
    JWT_ACCESS_EXPIRATION: '15m',
    JWT_REFRESH_EXPIRATION: '7d',
    S3_ENDPOINT: 'http://localhost:9000',
    S3_REGION: 'test',
    S3_BUCKET: 'test',
    S3_ACCESS_KEY: 'test',
    S3_SECRET_KEY: 'test',
    VNPAY_TMN_CODE: 'TEST',
    VNPAY_SECURE_SECRET: randomUUID(),
    INTERNAL_KEY: randomUUID(),
    IDENTITY_URL: 'http://127.0.0.1:49101',
    CATALOG_URL: 'http://127.0.0.1:49102',
    ORDERING_URL: 'http://127.0.0.1:49103',
  };
  const databases = {};
  for (const [i, name] of ['identity', 'catalog', 'ordering'].entries()) {
    const database = name + '_' + Date.now();
    await admin.query('create database ' + database);
    databases[name] = await db(database);
    await databases[name].query(require('node:fs').readFileSync(name + '-service/migrations/001-schema.sql', 'utf8'));
    if (name !== 'identity') await databases[name].query(fs.readFileSync(name + '-service/migrations/002-availability.sql', 'utf8'));
  }
  async function launch(name) {
    const i = ['identity', 'catalog', 'ordering'].indexOf(name);
    const child = spawn(process.execPath, [name + '-service/dist/main.js'], {
      env: { ...env, PORT: String(49101 + i), DB_NAME: databases[name].database },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    child.stdout.on('data', (buf) => {
      for (const line of buf.toString().split('\n')) if (line.includes('[AMQP]')) console.log(name, line.trim());
    });
    children[i] = child;
    for (let attempt = 0; attempt < 120; attempt++) {
      if (child.exitCode !== null) throw Error(name + ' failed');
      if (
        await fetch(env[name.toUpperCase() + '_URL'] + '/api/docs-json', { signal: AbortSignal.timeout(1000) })
          .then((r) => r.ok)
          .catch(() => false)
      )
        return;
      await wait(250);
    }
    throw Error(name + ' startup timeout');
  }
  await Promise.all(Object.keys(databases).map(launch));
  const { identity, catalog, ordering } = databases;
  const owned = {
    identity: ['users', 'refresh_tokens', 'reset_password_tokens'],
    catalog: ['categories', 'items', 'catalog_item_versions', 'outbox_events'],
    ordering: [
      'processed_events',
      'item_availability',
      'order_items',
      'orders',
      'tables',
      'order_cancellations',
      'payment_transactions',
      'payment_transaction_orders',
    ],
  };
  for (const [name, c] of Object.entries(databases)) {
    const tables = (await c.query("select tablename from pg_tables where schemaname='public'")).rows.map((r) => r.tablename);
    assert.deepEqual(tables.sort(), owned[name].sort());
  }

  const password = randomUUID();
  await identity.query("insert into users(email,password_hash,role,full_name) values ('test@example.org',$1,'OWNER','Owner')", [
    require('bcryptjs').hashSync(password, 6),
  ]);
  const tableId = (await ordering.query("insert into tables(name,capacity) values('A',4) returning id")).rows[0].id;
  await catalog.query("insert into items(name,price) values('Tea',25000)");
  async function call(url, body, headers = {}, status = 200, method = body ? 'POST' : 'GET') {
    const r = await fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    if (url.endsWith('/auth/login')) {
      const cookie = r.headers.get('set-cookie');
      assert.match(cookie, /HttpOnly/i);
      const refreshed = await fetch(env.IDENTITY_URL + '/api/auth/refresh', { method: 'POST', headers: { cookie: cookie.split(';')[0] } });
      assert.equal(refreshed.status, 200);
      assert.ok((await refreshed.json()).data.accessToken);
    }
    const json = await r.json();
    assert.equal(r.status, status, JSON.stringify(json).slice(0, 230));
    return json.data;
  }
  const login = await call(env.IDENTITY_URL + '/api/auth/login', { email: 'test@example.org', password });
  const headers = { authorization: 'Bearer ' + login.accessToken };
  await call(env.CATALOG_URL + '/api/internal/items', [1], {}, 401);
  await call(env.ORDERING_URL + '/api/orders', undefined, {}, 401);
  await call(env.ORDERING_URL + '/api/orders', undefined, headers);
  const body = { tableId, items: [{ itemId: 1, quantity: 2 }] };
  const order = await call(env.ORDERING_URL + '/api/orders', body, {}, 201);
  assert.equal(Number(order.totalAmount), 50000);
  const detail = await call(env.ORDERING_URL + '/api/orders/' + order.id, undefined, headers);
  assert.equal(detail.orderItems[0].item.name, 'Tea');
  assert(!('item' in order.orderItems[0]));
  for (const status of ['PREPARING', 'SERVED', 'PAID']) {
    const result = await call(
      env.ORDERING_URL + '/api/orders/' + order.id + '/status',
      status === 'PAID' ? { status, paymentMethod: 'CASH' } : { status },
      headers,
      200,
      'PATCH',
    );
    assert.equal(result.status, status);
  }
  assert.equal((await ordering.query('select status from tables')).rows[0].status, 'AVAILABLE');
  assert.equal((await call(env.ORDERING_URL + '/api/reports/bestsellers', undefined, headers))[0].itemName, 'Tea');
  const next = await call(env.ORDERING_URL + '/api/orders', body, {}, 201);
  const cancelled = await call(
    env.ORDERING_URL + '/api/orders/' + next.id + '/status',
    { status: 'CANCEL', cancelReason: 'Customer changed order' },
    headers,
    200,
    'PATCH',
  );
  assert.equal(cancelled.status, 'CANCEL');
  assert.equal((await ordering.query('select status from tables')).rows[0].status, 'AVAILABLE');
  await call(env.CATALOG_URL + '/api/items', undefined, headers);
  if (process.argv.includes('--events')) await require('./events.cjs')({ env, headers, call, catalog, ordering, launch, children });
  await identity.query("update users set role='STAFF'");
  await call(env.CATALOG_URL + '/api/items', undefined, headers, 403);
  await catalog.query("update items set is_remain=false, name='New tea', price=30000");
  const historic = await call(env.ORDERING_URL + '/api/orders/track/' + order.trackingCode);
  assert.equal(historic.orderItems[0].item.name, 'Tea');
  assert.equal(Number(historic.orderItems[0].priceAtOrder), 25000);
  await call(env.ORDERING_URL + '/api/orders', body, {}, 400);
  await identity.query('update users set is_active=false');
  await call(env.ORDERING_URL + '/api/orders', undefined, headers, 401);
  children[1].kill();
  await wait(300);
  await call(env.ORDERING_URL + '/api/orders', body, {}, 503);
  assert.equal((await ordering.query('select * from orders')).rowCount, 2);
  console.log('Smoke OK');
  require('./contract.cjs');
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const c of children) c?.kill();
    for (const c of clients) await c.end();
  });
