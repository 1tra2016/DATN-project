import { sleep } from 'k6';
import { setupOrders, create, settle, getAuthToken, get, assert, run, number } from './common.js';
export const options = { vus: 1, iterations: 1, setupTimeout: '2m', thresholds: { iteration_ok: ['rate==1'], checks: ['rate==1'] } };
const auth = __ENV.SERVICE === 'identity';
export function setup() {
  if (!auth && __ENV.SERVICE !== 'rabbitmq') throw Error('Set SERVICE=identity or rabbitmq');
  const ctx = auth ? {token: getAuthToken()} : setupOrders();
  return ctx;
}
export default function (ctx) {
  run(() => {
    const order = auth ? null : create(ctx, true);
    console.log('Pause test service now: ' + __ENV.SERVICE);
    sleep(number('DELAY', 15));
    if (auth) assert(Array.isArray(get('/tables', 'protected_tables', ctx.token)), 'JWT during identity outage');
    else settle(ctx, order, true);
  });
}
