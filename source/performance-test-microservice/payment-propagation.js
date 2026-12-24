import { options as config, run, setupOrders, create, settle } from './common.js';
export const options = config();
export const setup = setupOrders;
export default function (ctx) {
  run(() => settle(ctx, create(ctx, true)));
}
