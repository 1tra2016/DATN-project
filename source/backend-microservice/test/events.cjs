const assert = require('node:assert/strict');
const { once } = require('node:events');
const { io } = require('socket.io-client');

module.exports = async ({ env, headers, call }) => {
  const socket = io(env.CATALOG_URL, {
    path: '/socket.io/menu', transports: ['websocket'], autoConnect: false,
  });
  const next = event => once(socket, event, { signal: AbortSignal.timeout(5000) });
  try {
    const connected = next('connect');
    socket.connect();
    await connected;
    for (const isRemain of [false, true]) {
      const received = next('menu:item-availability-changed');
      await call(env.CATALOG_URL + '/api/items/1/availability', { isRemain }, headers, 200, 'PATCH');
      assert.deepEqual((await received)[0], { itemId: 1, isRemain });
    }
    console.log('PASS direct Catalog Socket.IO availability');
  } finally {
    socket.disconnect();
  }
};
