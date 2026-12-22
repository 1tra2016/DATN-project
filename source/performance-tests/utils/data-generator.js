import http from 'k6/http';
import { fail } from 'k6';
import { API_URL, jsonParams } from './config.js';
import { getAuthToken } from './auth.js';
import { expectEnvelope } from './helpers.js';

export function loadOrderContext(requireStaffToken) {
  const code = __ENV.TABLE_CODE?.trim().toUpperCase();
  const token = requireStaffToken || !code ? getAuthToken() : null;
  const menuItems = loadAvailableMenuItems();
  const table = loadTestTable(token, code);

  return {
    token,
    tableId: table.id,
    tableCode: table.tableCode,
    menuItems,
  };
}

export function loadMenuPagination() {
  const response = http.get(`${API_URL}/customer/items?limit=100&page=1`, {
    tags: { name: 'customer_menu_setup' },
  });
  const data = expectEnvelope(response, 200, 'menu setup');

  if (!Array.isArray(data.items) || !Number.isInteger(data.totalPages)) {
    fail('Menu API did not return the documented pagination data.');
  }

  return { totalPages: Math.max(data.totalPages, 1) };
}

function loadAvailableMenuItems() {
  const firstResponse = http.get(
    `${API_URL}/customer/items?limit=100&page=1`,
    { tags: { name: 'order_menu_setup' } },
  );
  const firstPage = expectEnvelope(firstResponse, 200, 'order menu setup');

  if (!Array.isArray(firstPage.items) || !Number.isInteger(firstPage.totalPages)) {
    fail('Menu API did not return the documented pagination data.');
  }

  const items = [...firstPage.items];
  for (let page = 2; page <= firstPage.totalPages; page += 1) {
    const response = http.get(
      `${API_URL}/customer/items?limit=100&page=${page}`,
      { tags: { name: 'order_menu_setup' } },
    );
    const data = expectEnvelope(response, 200, `order menu page ${page}`);
    if (!Array.isArray(data.items)) {
      fail(`Menu page ${page} did not return an items array.`);
    }
    items.push(...data.items);
  }

  const availableItems = items.filter(
    (item) => item.isRemain === true && Number.isInteger(Number(item.id)),
  );

  if (__ENV.ITEM_ID) {
    const requestedId = Number(__ENV.ITEM_ID);
    const selectedItem = availableItems.find(
      (item) => Number(item.id) === requestedId,
    );
    if (!Number.isInteger(requestedId) || !selectedItem) {
      fail(`ITEM_ID=${__ENV.ITEM_ID} was not found in the in-stock customer menu.`);
    }
    return [selectedItem];
  }

  if (availableItems.length === 0) {
    fail('No in-stock menu items were returned by GET /api/customer/items.');
  }

  return availableItems;
}

function loadTestTable(token, code) {
  if (code && !/^TB[23456789A-HJ-NP-Z]{8}$/.test(code)) fail('Invalid TABLE_CODE');
  if (!token && code) {
    const response = http.get(`${API_URL}/tables/code/${code}`, {
      tags: { name: 'test_table_by_code_setup' },
    });
    const table = expectEnvelope(response, 200, 'public table lookup');
    if (table.status === 'CLOSED') fail('TABLE_CODE refers to a closed table');
    return table;
  }
  const response = http.get(`${API_URL}/tables`, {
    headers: { Authorization: `Bearer ${token}` },
    tags: { name: 'available_tables_setup' },
  });
  const tables = expectEnvelope(response, 200, 'table list');
  const candidates = tables.filter((table) => table.status !== 'CLOSED' &&
    (code ? table.tableCode === code :
      __ENV.TABLE_ID ? table.id === Number(__ENV.TABLE_ID) : table.status === 'AVAILABLE'));
  if (!candidates.length) fail('No matching table available. Check TABLE_CODE or numeric TABLE_ID.');
  return candidates[Math.floor(Math.random() * candidates.length)];
}
