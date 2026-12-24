import { sleep } from 'k6';
import { options as config, run, setupOrders, create, settle, menu, get, track, assert } from './common.js';
import { updateOrderStatus } from '../performance-tests/utils/helpers.js';
export const options = config();
export const setup = setupOrders;
export default function (ctx) {
  run(() => {
    // Keep the full customer/kitchen/cashier flow on the VU that created the order.
    const slot = (__VU - 1 + __ITER) % 10;
    if (slot < 5) return menu();
    if (slot < 7) return get('/tables', 'tables', ctx.token);
    const order = create(ctx);
    sleep(0.5);
    updateOrderStatus(ctx.token, order.id, 'PREPARING');
    assert(track(order) === 'PREPARING', 'customer sees kitchen status');
    sleep(1);
    updateOrderStatus(ctx.token, order.id, 'SERVED');
    settle(ctx, order);
  });
}
