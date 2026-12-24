// Run after building both services against two disposable, empty databases.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync, readdirSync } = require('node:fs');
const url = process.env.LATE_TEST_DATABASE_URL;
assert(url && new URL(url).pathname === '/late_test');
const payment = require('../payment-service/node_modules/typeorm');
const ordering = require('../ordering-service/node_modules/typeorm');
const { paymentEntities } = require('../payment-service/dist/modules/payments/entities/index.js');
const { PaymentsService } = require('../payment-service/dist/modules/payments/payments.service.js');
const { OrdersService } = require('../ordering-service/dist/modules/orders/orders.service.js');
const db = new payment.DataSource({ type: 'postgres', url, entities: paymentEntities });
const od = new ordering.DataSource({
  type: 'postgres',
  url: url.replace('/late_test', '/order_test'),
  entities: [__dirname + '/../ordering-service/dist/modules/**/*.entity.js'],
});
const q = (sql, args) => db.query(sql, args);
const oq = (sql, args) => od.query(sql, args);
const orders = new OrdersService(null, null, null, { emit() {}, emitToRoom() {} }, od);
const stripe = {
  assertConfigured() {},
  async createCheckoutSession(id) {
    return { id: 'cs_' + id, url: 'https://stripe.test/' + id };
  },
  async retrieveCheckoutSession(id) {
    return { id, status: 'open' };
  },
  async expireCheckoutSession(id) {
    return {
      id,
      status: 'expired',
      metadata: { paymentId: id.slice(3), tableId: '1' },
      client_reference_id: id.slice(3),
      currency: 'vnd',
      amount_total: 50000,
    };
  },
};
const service = new PaymentsService(
  db,
  { verifyIpnCall: async () => ({ isVerified: true }), buildPaymentUrl: (o) => 'https://test/' + o.vnp_TxnRef },
  stripe,
  { getOrThrow: () => 'https://test/' },
);
const calls = [];
service.ordering = async (path, body) => {
  calls.push(path);
  return orders[path](path === 'reserve' ? body : body.id);
};
const pay = (a, ref = a.attemptId) =>
  service.handleVnpayIpn({
    vnp_TxnRef: a.attemptId,
    vnp_TransactionNo: ref,
    vnp_Amount: String(a.amount * 100),
    vnp_ResponseCode: '00',
    vnp_TransactionStatus: '00',
  });
const start = (...orderIds) => service.createStaffPayment({ tableId: 1, orderIds, provider: 'VNPAY' }, '127.0.0.1');
const event = async (id) => {
  const rows = await q('select payload from payment_outbox_events where aggregate_id=$1', [id]);
  assert.equal(rows.length, 1);
  return rows[0].payload;
};
async function run() {
  process.env.PAYMENT_INTERNAL_KEY = randomUUID();
  await db.initialize();
  await od.initialize();
  for (const [name, source] of [
    ['payment', db],
    ['ordering', od],
  ]) {
    const root = name + '-service/migrations/';
    for (const file of readdirSync(root)
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      const sql = readFileSync(root + file, 'utf8');
      if (file.startsWith('011')) {
        if (name === 'payment') {
          const id = randomUUID();
          await q("insert into payment_transactions(id,provider,status,amount,table_id,expires_at) values($1,'CASH','SUCCESS',500,1,now())", [id]);
          await q('insert into payment_transaction_orders values($1,900)', [id]);
        }
        await source.query(sql);
      }
      await source.query(sql);
    }
  }
  assert.equal((await q("SELECT * FROM payment_transactions WHERE order_ids='{900}' AND successful_attempt_id=id")).length, 1);
  console.log('PASS legacy payment preserved and migrations repeatable');
  const runner = db.createQueryRunner();
  try {
    const tables = await runner.query("SELECT tablename FROM pg_tables WHERE schemaname='public'");
    assert.deepEqual(db.entityMetadatas.map((m) => m.tableName).sort(), tables.map((t) => t.tablename).sort());
    for (const metadata of db.entityMetadatas) {
      const table = await runner.getTable(metadata.tableName);
      const columns = metadata.columns.map((c) => [c.databaseName, db.driver.normalizeType(c), c.isNullable, c.isPrimary]);
      assert.deepEqual(columns.sort(), table.columns.map((c) => [c.name, c.type, c.isNullable, c.isPrimary]).sort(), metadata.tableName);
      const references = (keys) =>
        keys.map((k) => [k.columnNames, k.referencedTableName ?? k.referencedEntityMetadata.tableName, k.referencedColumnNames]).sort();
      assert.deepEqual(references(metadata.foreignKeys), references(table.foreignKeys), metadata.tableName);
      await db.getRepository(metadata.target).find({ take: 1 });
    }
    console.log('PASS Payment entities match migrated tables, column types, nullability and keys');
  } finally {
    await runner.release();
  }
  await oq("insert into tables(name,capacity,table_code) values('Test',4,'TB23U6A8QK')");
  await oq("insert into orders(table_id,tracking_code,status,total_amount) select 1,'ORDER'||n,'SERVED',50000 from generate_series(1,12) n");
  const a = await start(1, 2);
  const b = await service.changeCheckout(a.reference, 'VNPAY', '127.0.0.1', 'staff');
  assert.equal(a.reference, b.reference);
  assert.notEqual(a.attemptId, b.attemptId);
  await Promise.all([pay(a), pay(b), pay(a)]);
  assert.deepEqual(calls, ['reserve']);
  const success = await event(a.reference);
  assert.equal((await service.listReviews()).length, 1);
  const duplicate = (await service.listReviews())[0];
  assert.equal(duplicate.exception_type, 'DUPLICATE_PAYMENT');
  await service.recordRefund(duplicate.id, { status: 'REFUNDED', amount: 100000, reference: 'r1' });
  assert.equal((await service.listReviews()).length, 0);
  await Promise.all([orders.applyPayment(success), orders.applyPayment(success)]);
  assert.equal((await oq("SELECT * FROM orders WHERE status='PAID'")).length, 2);
  assert.equal((await oq('SELECT * FROM checkout_reservations')).length, 0);
  console.log('PASS stable payment ID, concurrent captures, replay, one final event, refund by attempt');
  const old = await start(3);
  await q("UPDATE payment_transactions SET expires_at=now()-interval '3 minutes',release_at=now()-interval '1 minute' WHERE id=$1", [old.reference]);
  await service.reconcile();
  await orders.applyPayment(await event(old.reference));
  const next = await start(3);
  await pay(old);
  assert.equal((await service.listReviews())[0].exception_type, 'LATE_PAYMENT');
  assert.equal((await oq('SELECT payment_id FROM checkout_reservations WHERE order_id=3'))[0].payment_id, next.reference);
  await pay(next);
  assert((await service.listReviews()).some((a) => a.exception_type === 'OVERLAPPING_RECEIPT'));
  console.log('PASS expired hold, late receipt, overlapping session protected');
  const grace = await start(4);
  await q("UPDATE payment_transactions SET expires_at=now()-interval '1 minute',release_at=now()+interval '1 minute' WHERE id=$1", [grace.reference]);
  await assert.rejects(service.changeCheckout(grace.reference, 'STRIPE', '127.0.0.1', 'staff'));
  await pay(grace);
  await orders.applyPayment(await event(grace.reference));
  assert((await orders.result(grace.reference)).succeeded);
  const rejected = await start(5);
  await pay(rejected);
  await oq('DELETE FROM checkout_reservations WHERE order_id=5');
  await orders.applyPayment(await event(rejected.reference));
  await q("UPDATE payment_outbox_events SET status='published',published_at=now()-interval '2 minutes' WHERE aggregate_id=$1", [rejected.reference]);
  await service.reconcile();
  assert((await service.listReviews()).some((x) => x.exception_type === 'INVALID_RESERVATION'));
  console.log('PASS grace period, rejected application and reconciliation');
  const s = await start(6);
  const attempt = await service.changeCheckout(s.reference, 'STRIPE', '127.0.0.1', 'staff');
  const session = { ...(await stripe.expireCheckoutSession('cs_' + attempt.attemptId)), status: 'complete', payment_status: 'paid' };
  await service.completeStripePayment(session);
  await service.completeStripePayment(session);
  assert.equal((await event(s.reference)).data.method, 'STRIPE');
  await pay(s);
  assert((await service.listReviews()).some((x) => x.id === s.attemptId));
  const cash = await start(8);
  const waitResult = service.waitForResult.bind(service);
  service.waitForResult = async (id) => {
    await orders.applyPayment(await event(id));
    return waitResult(id);
  };
  const paid = await service.collectAtCounter(cash.reference, 'CASH');
  assert.equal(paid[0].paymentMethod, 'CASH');
  await assert.rejects(service.collectAtCounter(cash.reference, 'CASH'));
  const cancel = await start(9);
  const send = service.ordering;
  service.ordering = async (path, body) => {
    if (path === 'result' && body.id === cancel.reference) await orders.applyPayment(await event(body.id));
    return send(path, body);
  };
  await assert.throws(() => service.cancelCustomerCheckout(cancel.reference, 'invalid', '127.0.0.1'));
  assert.deepEqual(await service.cancelCheckout(cancel.reference, '127.0.0.1'), { released: true });
  await pay(cancel);
  assert((await service.listReviews()).some((x) => x.id === cancel.attemptId && x.exception_type === 'LATE_PAYMENT'));
  const expireStripe = await start(10);
  await service.changeCheckout(expireStripe.reference, 'STRIPE', '127.0.0.1', 'staff');
  await q("UPDATE payment_transactions SET expires_at=now()-interval '3 minutes', release_at=now()-interval '1 minute' WHERE id=$1", [
    expireStripe.reference,
  ]);
  await service.reconcile();
  await orders.applyPayment(await event(expireStripe.reference));
  assert.equal((await oq('SELECT * FROM checkout_reservations WHERE order_id=10')).length, 0);
  console.log('PASS counter, cancellation authority, Stripe expiry and release');
  const lost = service.ordering;
  service.ordering = async (path, body) => {
    const value = await lost(path, body);
    if (path === 'reserve') throw Error('timeout');
    return value;
  };
  await assert.rejects(start(7), /timeout/);
  assert.equal((await oq('SELECT * FROM checkout_reservations WHERE order_id=7')).length, 0);
  console.log('PASS Stripe, previous link paid late, lost reserve response');
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const source of [db, od]) if (source.isInitialized) await source.destroy();
  });
