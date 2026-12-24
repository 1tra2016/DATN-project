import http from 'k6/http';
import { options as config, run, setupOrders, create, request, validatePaid, track, assert } from './common.js';

export const options = config();
export const setup = setupOrders;
const cases = {
  single: [[0], [0]],
  same: [[0,1], [0,1]],
  partial: [[0,1], [1,2]],
  disjoint: [[0,1], [2,3]],
};
const mode = __ENV.CASE || 'single';
if (!Object.hasOwn(cases, mode)) throw Error('Unknown CASE');

export default function (ctx) {
  run(() => {
    const orders = Array.from({ length: 1 + Math.max(...cases[mode].flat()) }, () => create(ctx, true));
    const groups = cases[mode].map(ids => ids.map(i => orders[i]));
    const responses = http.batch(groups.map(g => request(ctx, g, [200,400,409])));
    const paid = new Set();
    responses.forEach((r, i) => {
      if (r.status === 200) {
        validatePaid(r, groups[i]);
        groups[i].forEach(o => paid.add(o.id));
      } else {
        assert((r.status === 409 && /PAYMENT_IN_PROGRESS|already in progress|already received or under review/i.test(r.body)) ||
          (r.status === 400 && /INVALID_ORDER_STATUS_TRANSITION|Order is not payable/i.test(r.body)), 'reservation conflict or already paid');
      }
    });
    assert(responses.filter(r => r.status === 200).length === (mode === 'disjoint' ? 2 : 1), 'correct winner count');
    for (const o of orders) {
      console.log((paid.has(o.id) ? 'EXPECT_PAID=' : 'EXPECT_SERVED=') + o.id);
      assert(track(o) === (paid.has(o.id) ? 'PAID' : 'SERVED'), 'final state after concurrent checkout');
    }
  });
}
