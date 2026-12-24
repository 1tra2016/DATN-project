import { options as config, run, setupOrders, cycle } from './common.js';
export const options = config();
export const setup = setupOrders;
export default function (ctx) {
  run(() => cycle(ctx));
}
