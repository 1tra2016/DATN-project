import http from 'k6/http';
import { check } from 'k6';
import { Rate } from 'k6/metrics';
import { API_URL, COMMON_THRESHOLDS } from './utils/config.js';
import { loadOrderContext } from './utils/data-generator.js';
import {
  checkoutOrder,
  createRandomOrder,
  expectEnvelope,
  updateOrderStatus,
} from './utils/helpers.js';
import { writeHtmlReport } from './utils/summary.js';

const transactionSuccessRate = new Rate('transaction_success_rate');

export const options = {
  vus: 1,
  duration: '1m',
  thresholds: {
    ...COMMON_THRESHOLDS,
    transaction_success_rate: ['rate>0.99'],
  },
};

export function setup() {
  return loadOrderContext(true);
}

export function handleSummary(data) {
  return writeHtmlReport(data, 'order-lifecycle');
}

export default function (context) {
  let succeeded = false;
  try {
    const order = createRandomOrder(context);

    updateOrderStatus(context.token, order.id, 'PREPARING');
    updateOrderStatus(context.token, order.id, 'SERVED');
    checkoutOrder(context.token, context.tableId, order.id);

    const trackedResponse = http.get(
      `${API_URL}/orders/track/${encodeURIComponent(order.trackingCode)}`,
      { tags: { name: 'track_paid_order' } },
    );
    const trackedOrder = expectEnvelope(
      trackedResponse,
      200,
      'track paid order',
    );

    if (
      trackedOrder.status !== 'PAID' ||
      Number(trackedOrder.id) !== Number(order.id) ||
      Number(trackedOrder.totalAmount) !== Number(order.totalAmount)
    ) {
      check(trackedOrder, {
        'tracked order retains final PAID state and order total': () => false,
      });
      throw new Error(
        'Tracked order did not preserve its final paid state and total.',
      );
    }

    check(trackedOrder, {
      'tracked order retains final PAID state and order total': () => true,
    });
    succeeded = true;
  } finally {
    transactionSuccessRate.add(succeeded);
  }
}
