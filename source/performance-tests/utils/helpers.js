import http from 'k6/http';
import { check, fail } from 'k6';
import { API_URL, jsonParams } from './config.js';

export function expectEnvelope(response, expectedStatus, label) {
  const statusOk = check(response, {
    [`${label}: status ${expectedStatus}`]: (result) =>
      result.status === expectedStatus,
  });
  if (!statusOk) {
    fail(`${label} returned HTTP ${response.status}; expected ${expectedStatus}.`);
  }

  const body = response.json();
  const envelopeOk = check(body, {
    [`${label}: success envelope and data`]: (result) =>
      result !== null &&
      result.success === true &&
      Object.prototype.hasOwnProperty.call(result, 'data'),
  });
  if (!envelopeOk) {
    fail(`${label} response did not match { success: true, data: ... }.`);
  }

  return body.data;
}

export function createRandomOrder(context) {
  const item =
    context.menuItems[Math.floor(Math.random() * context.menuItems.length)];
  const quantity = Math.floor(Math.random() * 3) + 1;
  const expectedTotal = Number(item.price) * quantity;
  const response = http.post(
    `${API_URL}/orders`,
    JSON.stringify({
      tableCode: context.tableCode,
      items: [{ itemId: Number(item.id), quantity }],
    }),
    jsonParams(null, 'create_order'),
  );
  const data = expectEnvelope(response, 201, 'create order');
  const amountMatches =
    Number.isFinite(Number(data.totalAmount)) &&
    Math.abs(Number(data.totalAmount) - expectedTotal) < 0.01;
  const orderOk = check(data, {
    'created order has an id, tracking code and NEW status': (order) =>
      Number.isInteger(Number(order.id)) &&
      typeof order.trackingCode === 'string' &&
      order.trackingCode.length > 0 &&
      order.status === 'NEW',
    'created order total equals item price times quantity': () => amountMatches,
  });

  if (!orderOk) {
    fail('Created order did not satisfy the order data or total validation.');
  }

  return data;
}

export function updateOrderStatus(token, orderId, status) {
  const response = http.patch(
    `${API_URL}/orders/${orderId}/status`,
    JSON.stringify({ status }),
    jsonParams(token, `order_status_${status.toLowerCase()}`),
  );
  const data = expectEnvelope(response, 200, `set order ${status}`);
  const statusOk = check(data, {
    [`order status is ${status}`]: (order) => order.status === status,
  });
  if (!statusOk) {
    fail(`Order status update response did not confirm ${status}.`);
  }
  return data;
}

export function checkoutOrder(token, tableId, orderId) {
  const response = http.post(
    `${API_URL}/payments/checkout-orders`,
    JSON.stringify({
      tableId,
      orderIds: [Number(orderId)],
      paymentMethod: 'CASH',
    }),
    jsonParams(token, 'cashier_checkout_order'),
  );
  const data = expectEnvelope(response, 200, 'cashier checkout');
  const paidOrder = Array.isArray(data)
    ? data.find((order) => Number(order.id) === Number(orderId))
    : null;
  const paymentOk = check(data, {
    'checkout response contains the order marked PAID by CASH': () =>
      paidOrder !== null &&
      paidOrder.status === 'PAID' &&
      paidOrder.paymentMethod === 'CASH',
  });

  if (!paymentOk) {
    fail('Cashier checkout did not return the selected order as PAID.');
  }

  return paidOrder;
}
