import { Rate } from 'k6/metrics';
import { COMMON_THRESHOLDS } from './utils/config.js';
import { loadOrderContext } from './utils/data-generator.js';
import { createRandomOrder } from './utils/helpers.js';
import { writeHtmlReport } from './utils/summary.js';

const orderSuccessRate = new Rate('order_success_rate');

export const options = {
  scenarios: {
    order_load: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '1m', target: 50 },
        { duration: '2m', target: 50 },
        { duration: '1m', target: 0 },
      ],
    },
  },
  thresholds: {
    ...COMMON_THRESHOLDS,
    order_success_rate: ['rate>0.99'],
  },
};

export function setup() {
  return loadOrderContext(false);
}

export function handleSummary(data) {
  return writeHtmlReport(data, 'order-load');
}

export default function (context) {
  let succeeded = false;
  try {
    createRandomOrder(context);
    succeeded = true;
  } finally {
    orderSuccessRate.add(succeeded);
  }
}
