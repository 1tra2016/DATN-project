// Run after building catalog-service. Exercise Socket.IO without a broker or database.
const { createServer } = require('node:http');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { MenuRealtime } = require('../catalog-service/dist/modules/items/menu-realtime.js');
const { ItemsService } = require('../catalog-service/dist/modules/items/item.service.js');

async function run() {
  const server = createServer();
  const realtime = new MenuRealtime({ httpAdapter: { getHttpServer: () => server } });
  realtime.onApplicationBootstrap();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const clients = [1, 2].map(() => io('http://127.0.0.1:' + server.address().port, {
    path: '/socket.io/menu', transports: ['websocket'], autoConnect: false, forceNew: true,
  }));
  const next = (client, event) => once(client, event, { signal: AbortSignal.timeout(4000) });
  const connect = async client => {
    const connected = next(client, 'connect');
    client.connect();
    await connected;
  };
  let isRemain = true;
  let rollback = false;
  const service = new ItemsService(null, null, {
    transaction: async fn => {
      const result = await fn({ findOne: async () => ({ id: 1, isRemain }), save: async (_, item) => item });
      if (rollback) throw Error('rollback');
      isRemain = result.saved.isRemain;
      return result;
    },
  }, realtime);
  try {
    await Promise.all(clients.map(connect));
    const events = clients.map(() => []);
    clients.forEach((client, i) => client.on('menu:item-availability-changed', e => events[i].push(e)));
    rollback = true;
    await assert.rejects(service.toggleAvailability(1, { isRemain: false }), /rollback/);
    rollback = false;
    await service.toggleAvailability(1, { isRemain: true });
    for (const value of [false, true]) {
      const received = clients.map(client => next(client, 'menu:item-availability-changed'));
      await service.toggleAvailability(1, { isRemain: value });
      for (const [event] of await Promise.all(received)) {
        assert.deepEqual(event, { itemId: 1, isRemain: value });
      }
      clients[1].disconnect();
      await connect(clients[1]);
    }
    for (const list of events) assert.deepEqual(list.map(e => e.isRemain), [false, true]);
    console.log('PASS two clients, reconnect, no publish on rollback or unchanged availability');
  } finally {
    clients.forEach(c => c.disconnect());
    realtime.onModuleDestroy();
    server.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
