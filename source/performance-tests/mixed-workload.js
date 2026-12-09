import http from 'k6/http';
import { check } from 'k6';
import {
  API_URL,
  COMMON_THRESHOLDS,
  jsonParams,
} from './utils/config.js';
import { loadOrderContext } from './utils/data-generator.js';
import {
  checkoutOrder,
  createRandomOrder,
  expectEnvelope,
  updateOrderStatus,
} from './utils/helpers.js';
import { writeHtmlReport } from './utils/summary.js';

export const options = {
  vus: 50,
  duration: '5m',
  thresholds: COMMON_THRESHOLDS,
};

export function setup() {
  return loadOrderContext(true);
}

export function handleSummary(data) {
  return writeHtmlReport(data, 'mixed-workload');
}

export default function (context) {
  const workload = Math.random() * 100;

  if (workload < 60) {
    const response = http.get(
      `${API_URL}/customer/items?limit=20&page=1`,
      { tags: { name: 'mixed_menu_browse' } },
    );
    const menu = expectEnvelope(response, 200, 'mixed menu browse');
    check(menu, {
      'mixed menu browse: items array is returned': (data) =>
        Array.isArray(data.items),
    });
    return;
  }

  if (workload < 80) {
    const response = http.get(`${API_URL}/tables?status=AVAILABLE`, {
      ...jsonParams(context.token, 'mixed_available_tables'),
    });
    const tables = expectEnvelope(response, 200, 'mixed table browse');
    check(tables, {
      'mixed table browse: response contains a list': (data) =>
        Array.isArray(data),
    });
    return;
  }

  const order = createRandomOrder(context);
  if (workload < 95) {
    return;
  }

  updateOrderStatus(context.token, order.id, 'PREPARING');
  updateOrderStatus(context.token, order.id, 'SERVED');
  checkoutOrder(context.token, context.tableId, order.id);
}
