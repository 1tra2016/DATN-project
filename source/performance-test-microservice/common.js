import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import { getAuthToken } from '../performance-tests/utils/auth.js';
import { API_URL, jsonParams } from '../performance-tests/utils/config.js';
import { expectEnvelope, updateOrderStatus } from '../performance-tests/utils/helpers.js';

export { API_URL, jsonParams, getAuthToken, expectEnvelope };
export function number(key, fallback, max = 100) {
  const value = Number(__ENV[key] || fallback);
  if (!Number.isInteger(value) || value < 1 || value > max) throw Error('Invalid ' + key);
  return value;
}
export function options(vus = 1, iterations = 1) {
  const users = number('VUS', vus);
  const load = __ENV.DURATION ? { duration: __ENV.DURATION } :
    { iterations: number('ITERATIONS', Math.max(users, iterations), 100000) };
  return { vus: users, ...load, thresholds: {
    checks: ['rate==1'], http_req_failed: ['rate<0.01'],
    iteration_ok: ['rate==1'],
  }, summaryTrendStats: ['avg','med','p(95)','p(99)','max'] };
}
const ok = new Rate('iteration_ok');
export function run(fn) {
  let pass = false;
  try { fn(); pass = true; }
  finally { ok.add(pass); if (__ENV.DURATION) sleep(0.5 + Math.random()); }
}
export function assert(value, name) {
  if (!check(value, { [name]: Boolean })) fail(name);
}
export function get(path, name, token) {
  return expectEnvelope(http.get(API_URL + path, jsonParams(token, name)), 200, name);
}
export function menu(page = 1) {
  const data = get('/customer/items?limit=100&page=' + page, 'menu');
  assert(Array.isArray(data.items) && data.page === page && Number.isInteger(data.totalPages), 'menu pagination');
  return data;
}
export function setupOrders() {
  if (__ENV.ALLOW_WRITE !== 'yes') fail('Set ALLOW_WRITE=yes only on a test deployment');
  const ids = (__ENV.TABLE_IDS || '').split(',').map(Number);
  if (!ids.every(id => Number.isInteger(id) && id > 0)) fail('Set TABLE_IDS to dedicated test table IDs');
  const token = getAuthToken();
  const tables = get('/tables', 'tables', token).filter(t =>
    ids.includes(Number(t.id)) && t.tableCode && t.status !== 'CLOSED');
  assert(tables.length === ids.length, 'all test tables found and open');
  const first = menu();
  const items = first.items;
  for (let i = 2; i <= first.totalPages; i++) items.push(...menu(i).items);
  const stock = items.filter(i => i.isRemain === true && Number(i.price) > 0);
  assert(stock.length >= number('ITEMS', 1, 20), 'enough available items');
  return { token, tables, stock };
}
export function table(ctx) {
  return ctx.tables[(Math.max(0, __VU - 1) + Math.max(0, __ITER)) % ctx.tables.length];
}
export function create(ctx, serve = false) {
  const start = Math.floor(Math.random() * ctx.stock.length);
  let total = 0;
  const items = Array.from({ length: number('ITEMS', 1, 20) }, (_, i) => {
    const item = ctx.stock[(start + i) % ctx.stock.length];
    total += Number(item.price);
    return { itemId: Number(item.id), quantity: 1 };
  });
  const body = { tableCode: table(ctx).tableCode, items };
  const order = expectEnvelope(http.post(API_URL + '/orders', JSON.stringify(body),
    jsonParams(null, 'create')), 201, 'create');
  assert(order.id && order.trackingCode && order.status === 'NEW' &&
    Math.abs(Number(order.totalAmount) - total) < 0.01, 'created order and total');
  if (serve) {
    updateOrderStatus(ctx.token, order.id, 'PREPARING');
    updateOrderStatus(ctx.token, order.id, 'SERVED');
  }
  return order;
}
export function track(order) {
  const data = get('/orders/track/' + encodeURIComponent(order.trackingCode), 'track');
  assert(Number(data.id) === Number(order.id) && Number(data.totalAmount) === Number(order.totalAmount), 'tracked id and amount');
  return data.status;
}
export function request(ctx, orders, expected = [200]) {
  return { method: 'POST', url: API_URL + '/payments/checkout-orders',
    body: JSON.stringify({ tableId: Number(table(ctx).id), orderIds: orders.map(o => Number(o.id)), paymentMethod: 'CASH' }),
    params: { ...jsonParams(ctx.token, 'cash_checkout'), responseCallback: http.expectedStatuses(...expected) } };
}
export function validatePaid(response, orders) {
  const paid = expectEnvelope(response, 200, 'checkout');
  assert(Array.isArray(paid) && paid.length === orders.length && orders.every(o =>
    paid.some(p => Number(p.id) === Number(o.id) && p.status === 'PAID' && p.paymentMethod === 'CASH')),
  'exact orders paid in cash');
}
const observed = new Trend('checkout_to_observed_paid_ms', true);
const lifecycle = new Trend('lifecycle_ms', true);
export function settle(ctx, order, recovery = false) {
  const req = request(ctx, [order], recovery ? [200,503] : [200]);
  console.log('EXPECT_PAID=' + order.id);
  const start = Date.now();
  const res = http.post(req.url, req.body, req.params);
  const pending = res.status === 503 && res.body.includes('Payment recorded');
  if (recovery) assert(pending, 'recorded pending confirmation');
  else if (!pending && res.status !== 0) validatePaid(res, [order]);
  const deadline = Date.now() + number('WAIT_SECONDS', recovery ? 90 : 10, 300) * 1000;
  while (track(order) !== 'PAID') {
    if (Date.now() >= deadline) fail('PAID timeout ' + order.id);
    sleep(0.5);
  }
  observed.add(Date.now() - start);
  if (!recovery) assert(res.status === 200, 'cashier received confirmation');
}
export function cycle(ctx) {
  const start = Date.now();
  settle(ctx, create(ctx, true));
  lifecycle.add(Date.now() - start);
}
