import { options as config, run, setupOrders, create } from './common.js';
export const options = config();
export const setup = setupOrders;
export default function (ctx) {
  run(() => create(ctx));
}
