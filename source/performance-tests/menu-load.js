import http from 'k6/http';
import { check } from 'k6';
import { API_URL, COMMON_THRESHOLDS } from './utils/config.js';
import { loadMenuPagination } from './utils/data-generator.js';
import { expectEnvelope } from './utils/helpers.js';
import { writeHtmlReport } from './utils/summary.js';

export const options = {
  vus: 20,
  duration: '2m',
  thresholds: COMMON_THRESHOLDS,
};

export function setup() {
  return loadMenuPagination();
}

export function handleSummary(data) {
  return writeHtmlReport(data, 'menu-load');
}

export default function (data) {
  const page = (__ITER % data.totalPages) + 1;
  const response = http.get(
    `${API_URL}/customer/items?limit=100&page=${page}`,
    { tags: { name: 'customer_menu_page' } },
  );
  const menu = expectEnvelope(response, 200, 'menu load');

  check(menu, {
    'menu load: items is an array': (result) => Array.isArray(result.items),
    'menu load: page matches requested page': (result) => result.page === page,
    'menu load: total and page count are valid': (result) =>
      Number.isInteger(result.total) &&
      Number.isInteger(result.totalPages) &&
      result.totalPages >= 0,
    'menu load: response time below 500ms': () =>
      response.timings.duration < 500,
  });
}
