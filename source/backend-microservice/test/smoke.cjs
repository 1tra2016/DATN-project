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
    EXPORT_OPENAPI: process.env.TRACE_TEST_JAEGER ? 'false' : 'true',
    NODE_ENV: 'test',
    ...require('../scripts/access-keys.cjs').generateKeys(),
    JWT_REFRESH_SECRET: randomUUID(),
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
    STRIPE_SECRET_KEY:'sk_test_dummy',STRIPE_WEBHOOK_SECRET:randomUUID(),
    PAYMENT_URL:'http://127.0.0.1:49104', PAYMENT_INTERNAL_KEY:randomUUID(), VNPAY_RETURN_URL:'http://localhost/api/payments/vnpay-return', CUSTOMER_APP_URL:'http://localhost:8080',
    ORDERING_URL: 'http://127.0.0.1:49103',
  };
  const databases = {};
  for (const [i, name] of ['identity', 'catalog', 'ordering', 'payment'].entries()) {
    const database = name + '_' + Date.now();
    await admin.query('create database ' + database);
    databases[name] = await db(database);
    await databases[name].query(require('node:fs').readFileSync(name + '-service/migrations/001-schema.sql', 'utf8'));
    const upgraded = ['payment','ordering'].includes(name) && (await databases[name].query(
      "SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name=$2",
      name==='payment'?['payment_transactions','order_ids']:['checkout_reservations','release_at']
    )).rowCount;
    if (!upgraded) {
    if(name==='payment')await databases[name].query(fs.readFileSync('payment-service/migrations/003-late-payments.sql','utf8'));
    if(name==='ordering')await databases[name].query(fs.readFileSync('ordering-service/migrations/003-reservations.sql','utf8'));
    if (['ordering','catalog'].includes(name)) await databases[name].query(fs.readFileSync(name + '-service/migrations/002-availability.sql', 'utf8'));
    if (['payment','catalog'].includes(name)) await databases[name].query(fs.readFileSync(name + '-service/migrations/004-tracing.sql', 'utf8'));
    if (name === 'catalog') await databases[name].query(fs.readFileSync('catalog-service/migrations/005-restrict-category-delete.sql', 'utf8'));
    if (name === 'catalog') await databases[name].query(fs.readFileSync('catalog-service/migrations/006-hard-delete-items.sql', 'utf8'));
    if (name === 'catalog') await databases[name].query(fs.readFileSync('catalog-service/migrations/007-inline-item-version.sql', 'utf8'));
    if (['catalog', 'ordering'].includes(name)) await databases[name].query(fs.readFileSync(name + '-service/migrations/010-direct-menu.sql', 'utf8'));
    if (name === 'catalog') await databases[name].query(fs.readFileSync('catalog-service/migrations/011-remove-item-version.sql', 'utf8'));
    if (name === 'catalog') await databases[name].query(fs.readFileSync('catalog-service/migrations/012-required-item-category.sql', 'utf8'));
    if (['ordering','payment'].includes(name)) await databases[name].query(fs.readFileSync(name+'-service/migrations/008-table-code.sql','utf8'));
    if (['ordering','payment'].includes(name)) await databases[name].query(fs.readFileSync(name+'-service/migrations/009-transfer.sql','utf8'));
      if (['ordering','payment'].includes(name)) await databases[name].query(fs.readFileSync(name+'-service/migrations/011-payment-sessions.sql','utf8'));
    }
    if (name === 'ordering') await databases[name].query(fs.readFileSync('ordering-service/migrations/012-order-item-name.sql', 'utf8'));
  }
  await require('./order-item-migration.cjs')(databases.ordering);
  async function launch(name) {
    const i = ['identity', 'catalog', 'ordering', 'payment'].indexOf(name);
    const child = spawn(process.execPath, [name + '-service/dist/main.js'], {
      env: { ...env, ...(name === 'identity' ? {} : { JWT_ACCESS_PRIVATE_KEY_B64: undefined, JWT_REFRESH_SECRET: undefined }), PORT: String(49101 + i), DB_NAME: databases[name].database },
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
    catalog: ['categories', 'items'],
    ordering: [
      'order_items',
      'orders',
      'tables',
      'order_cancellations',
      'checkout_reservations','checkout_results'],
    payment:['payment_outbox_events','payment_attempts','payment_refunds',
      'payment_transactions',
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
  const tableId = (await ordering.query("insert into tables(name,capacity,table_code) values('A',4,'TB23U6A8QK') returning id")).rows[0].id;
  await catalog.query("WITH c AS (INSERT INTO categories(name) VALUES ('Drinks') RETURNING id) INSERT INTO items(name,price,category_id) SELECT 'Tea',25000,id FROM c");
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
  const tableCode = 'TB23U6A8QK';
  const lookup = await call(env.ORDERING_URL + '/api/tables/code/' + tableCode);
  assert.equal(lookup.tableCode, tableCode);
  assert.ok(!('id' in lookup));
  assert.equal((await call(env.ORDERING_URL + '/api/tables/' + tableId, undefined, headers)).id, tableId);
  const body = { tableCode, items: [{ itemId: 1, quantity: 2 }] };
  const order = await call(env.ORDERING_URL + '/api/orders', body, {}, 201);
  assert.equal(order.tableCode, tableCode);
  assert.ok(!('tableId' in order));
  assert.equal((await call(env.ORDERING_URL+'/api/customer/tables/'+tableCode+'/orders'))[0].trackingCode,order.trackingCode);
  assert.equal(Number(order.totalAmount), 50000);
  const detail = await call(env.ORDERING_URL + '/api/orders/' + order.id, undefined, headers);
  assert.equal(detail.orderItems[0].itemName, 'Tea');
  assert(!('item' in order.orderItems[0]));
  if (process.argv.includes('--table-code')) {
    const tracked = await call(env.ORDERING_URL+'/api/orders/track/'+order.trackingCode);
    assert.equal(tracked.tableCode,tableCode);
    assert.ok(!('tableId' in tracked) && !('table' in tracked));
    const other = await call(env.ORDERING_URL+'/api/tables',{name:'B',capacity:4},headers,201);
    assert.match(other.tableCode,/^TB[23456789A-HJ-NP-Z]{8}$/);
    assert.ok(Number.isInteger(other.id) && other.id !== tableId);
    const join = await fetch(env.ORDERING_URL+'/api/tables/join/'+tableCode,{redirect:'manual'});
    assert.equal(join.status,302);
    assert.equal(new URL(join.headers.get('location')).searchParams.get('tableCode'),tableCode);
    await call(env.ORDERING_URL+'/api/orders',{tableId,items:body.items},{},400);
    for (const status of ['PREPARING','SERVED']) {
      await call(env.ORDERING_URL+'/api/orders/'+order.id+'/status',{status},headers,200,'PATCH');
    }
    const wrong = await fetch(env.PAYMENT_URL+'/api/payments/customer/checkout',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({tableCode:other.tableCode,trackingCodes:[order.trackingCode],provider:'VNPAY'})
    });
    assert.ok([400,404,409].includes(wrong.status), 'must reject a code from a different table: '+wrong.status);
    const tx = await call(env.PAYMENT_URL+'/api/payments/customer/checkout',
      {tableCode,trackingCodes:[order.trackingCode],provider:'VNPAY'});
    assert.match(tx.cancelToken,/^[a-f0-9]{64}$/);
    const conflict=await fetch(env.PAYMENT_URL+'/api/payments/checkout-orders',{
      method:'POST', headers:{...headers,'content-type':'application/json'},
      body:JSON.stringify({tableId,orderIds:[order.id],paymentMethod:'CASH'})
    });
    assert.equal(conflict.status,409);
    assert.equal((await conflict.json()).errorCode,'PAYMENT_IN_PROGRESS');
    const pendingUrl=env.PAYMENT_URL+'/api/payments/staff/pending/'+tableId;
    await call(pendingUrl,undefined,{},401);
    const sessions=await call(pendingUrl,undefined,headers);
    assert.equal(sessions[0].reference,tx.reference);
    assert.deepEqual(sessions[0].orderIds,[order.id]);
    assert.ok(!('cancelToken' in sessions[0]));
    await call(env.PAYMENT_URL+'/api/payments/customer/checkout/'+tx.reference+'/change-method',
      {cancelToken:'bad'}, {},403);
    await call(env.PAYMENT_URL+'/api/payments/staff/checkout/'+tx.reference+'/change-method',{}, {},401);
    const callback = new URL(new URL(tx.paymentUrl).searchParams.get('vnp_ReturnUrl'));
    assert.equal(callback.searchParams.get('tableCode'),tableCode);
    assert.equal(callback.searchParams.has('tableId'),false);
    assert.equal((await databases.payment.query('select table_id from payment_transactions where id=$1',[tx.reference])).rows[0].table_id, tableId);
    const status = await call(env.PAYMENT_URL+'/api/payments/customer/checkout/'+tx.reference+'/status',
      {cancelToken:tx.cancelToken});
    assert.equal(status.status,'PENDING');
    const again=await call(env.PAYMENT_URL+'/api/payments/customer/checkout/'+tx.reference+'/change-method',
      {cancelToken:tx.cancelToken,provider:'VNPAY'});
    assert.equal(again.reference,tx.reference);
    assert.notEqual(again.attemptId,tx.attemptId);
    assert.equal((await ordering.query('select payment_id from checkout_reservations where order_id=$1',[order.id])).rows[0].payment_id,tx.reference);
    console.log('PASS table code, redirect, order, reservation and VNPay callback URL');
    return;
  }
  for (const status of ['PREPARING', 'SERVED']) {
    const result = await call(
      env.ORDERING_URL + '/api/orders/' + order.id + '/status',
      { status },
      headers,
      200,
      'PATCH',
    );
    assert.equal(result.status, status);
  }
  await call(env.ORDERING_URL + '/api/orders/' + order.id + '/status',
    { status: 'PAID' }, headers, 400, 'PATCH');
  const paid = await call(env.PAYMENT_URL + '/api/payments/checkout-orders',
    { tableId, orderIds: [order.id], paymentMethod: 'CASH' }, headers);
  assert.equal(paid[0].status, 'PAID');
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
  if (process.argv.includes('--events')) await require('./events.cjs')({ env, headers, call });
  await require('./payments.cjs')({env,headers,call,ordering,payment:databases.payment,launch,children,body,tableId});
  const countBefore=(await ordering.query('select * from orders')).rowCount;
  await catalog.query("update items set is_remain=false, name='New tea', price=30000");
  await call(env.ORDERING_URL + '/api/orders', body, {}, 400);
  await call(env.CATALOG_URL + '/api/items/1', undefined, headers, 200, 'DELETE');
  assert.equal((await catalog.query('select id from items where id=1')).rowCount, 0);
  await call(env.CATALOG_URL + '/api/items/1', undefined, headers, 404, 'DELETE');
  await call(env.ORDERING_URL + '/api/orders', body, {}, 404);
  const historic = await call(env.ORDERING_URL + '/api/orders/track/' + order.trackingCode);
  assert.equal(historic.orderItems[0].itemName, 'Tea');
  assert.equal(Number(historic.orderItems[0].priceAtOrder), 25000);
  const sales = await call(env.ORDERING_URL + '/api/reports/bestsellers', undefined, headers);
  assert.ok(sales.some(row => row.itemName === 'Tea'));
  await identity.query("update users set role='STAFF'");
  const staff = await call(env.IDENTITY_URL + '/api/auth/login', { email: 'test@example.org', password });
  await call(env.CATALOG_URL + '/api/items', undefined, { authorization: 'Bearer ' + staff.accessToken }, 403);
  await identity.query('update users set is_active=false');
  await call(env.IDENTITY_URL + '/api/auth/profile', undefined, headers, 401);
  // Local authorization uses the signed snapshot until expiry.
  await call(env.ORDERING_URL + '/api/orders', undefined, headers, 200);
  children[1].kill();
  await wait(300);
  await call(env.ORDERING_URL + '/api/orders', body, {}, 503);
  assert.equal((await ordering.query('select * from orders')).rowCount, countBefore);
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
