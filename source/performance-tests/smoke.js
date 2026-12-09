import http from 'k6/http';
import { check, sleep } from 'k6';
import {
  API_URL,
  COMMON_THRESHOLDS,
  jsonParams,
} from './utils/config.js';
import { expectEnvelope } from './utils/helpers.js';
import { writeHtmlReport } from './utils/summary.js';

export const options = {
  vus: 1,
  duration: '30s',
  thresholds: COMMON_THRESHOLDS,
};

export function handleSummary(data) {
  return writeHtmlReport(data, 'smoke');
}

export default function () {
  const health = http.get(`${API_URL}`, { tags: { name: 'health' } });
  check(health, {
    'health: status 200': (response) => response.status === 200,
    'health: response time below 500ms': (response) => response.timings.duration < 500,
    'health: response body is Hello World': (response) => response.body === 'Hello World!',
  });

  const menu = http.get(`${API_URL}/customer/items?limit=20`, {
    tags: { name: 'customer_menu' },
  });
  const menuData = expectEnvelope(menu, 200, 'menu');
  check(menuData, {
    'menu: paginated items are returned': (data) =>
      Array.isArray(data.items) &&
      Number.isInteger(data.page) &&
      Number.isInteger(data.totalPages),
  });
  check(menu, {
    'menu: response time below 500ms': (response) => response.timings.duration < 500,
  });

  const categories = http.get(`${API_URL}/categories`, {
    tags: { name: 'public_categories' },
  });
  const categoryData = expectEnvelope(categories, 200, 'categories');
  check(categoryData, {
    'categories: response contains a list': (data) => Array.isArray(data),
  });

  const paymentMethods = http.get(`${API_URL}/payments/customer/methods`, {
    ...jsonParams(null, 'customer_payment_methods'),
  });
  const methodsData = expectEnvelope(paymentMethods, 200, 'payment methods');
  check(methodsData, {
    'payment methods: response contains available methods': (data) =>
      Array.isArray(data) && data.length > 0,
  });
  check(paymentMethods, {
    'payment methods: response time below 500ms': (response) =>
      response.timings.duration < 500,
  });

  sleep(1);
}
