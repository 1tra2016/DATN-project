import { options as config, run, menu, get, assert } from './common.js';
export const options = config();
export default function () {
  run(() => {
    menu();
    assert(Array.isArray(get('/categories', 'categories')), 'category list');
    assert(get('/payments/customer/methods', 'methods').length > 0, 'payment methods');
  });
}
