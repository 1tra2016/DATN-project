import http from 'k6/http';
import { fail } from 'k6';
import { API_URL, jsonParams } from './config.js';
import { getAuthToken } from './auth.js';
import { expectEnvelope } from './helpers.js';

export function loadOrderContext(requireStaffToken) {
  const configuredTableId = __ENV.TABLE_ID?.trim();
  const tableCode = __ENV.TABLE_CODE?.trim();
  const tableIdIsUuid =
    !!configuredTableId &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      configuredTableId,
    );
  const needsStaffToken =
    requireStaffToken || !configuredTableId || !!tableCode || !tableIdIsUuid;
  const token = needsStaffToken ? getAuthToken() : null;
  const menuItems = loadAvailableMenuItems();
  const tableId = loadTestTable(token);

  return {
    token,
    tableId,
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

function loadTestTable(token) {
  const configuredTableCode =
    __ENV.TABLE_CODE?.trim() ||
    (__ENV.TABLE_ID &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      __ENV.TABLE_ID.trim(),
    )
      ? __ENV.TABLE_ID.trim()
      : undefined);

  if (configuredTableCode) {
    if (!token) {
      fail('TABLE_CODE requires AUTH_EMAIL and AUTH_PASSWORD to resolve the mini-UUID.');
    }

    const response = http.get(`${API_URL}/tables`, {
      headers: { Authorization: `Bearer ${token}` },
      tags: { name: 'test_table_by_code_setup' },
    });
    const data = expectEnvelope(response, 200, 'table list for mini-UUID');

    if (!Array.isArray(data)) {
      fail('GET /api/tables did not return a table list.');
    }

    const table = data.find(
      (entry) =>
        typeof entry.miniUuid === 'string' &&
        entry.miniUuid.toUpperCase() === configuredTableCode.toUpperCase(),
    );
    if (!table) {
      fail(
        `TABLE_CODE=${configuredTableCode} was not found in GET /api/tables.`,
      );
    }
    if (table.status === 'CLOSED') {
      fail(`TABLE_CODE=${configuredTableCode} refers to a CLOSED table.`);
    }
    return table.id;
  }

  if (__ENV.TABLE_ID) {
    const response = http.get(
      `${API_URL}/tables/${encodeURIComponent(__ENV.TABLE_ID)}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        tags: { name: 'test_table_setup' },
      },
    );
    const data = expectEnvelope(response, 200, 'test table');
    if (data.status === 'CLOSED') {
      fail('TABLE_ID refers to a CLOSED table, which cannot accept orders.');
    }
    return data.id;
  }

  const response = http.get(`${API_URL}/tables?status=AVAILABLE`, {
    headers: { Authorization: `Bearer ${token}` },
    tags: { name: 'available_tables_setup' },
  });
  const data = expectEnvelope(response, 200, 'available tables');

  if (!Array.isArray(data) || data.length === 0) {
    fail(
      'No AVAILABLE table was returned by GET /api/tables. Set TABLE_CODE to an existing table mini-UUID, TABLE_ID to an existing table UUID, or make a table AVAILABLE.',
    );
  }

  return data[Math.floor(Math.random() * data.length)].id;
}
