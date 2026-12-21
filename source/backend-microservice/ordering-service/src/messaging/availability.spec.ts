import { randomUUID } from 'node:crypto';
import { AvailabilityConsumer, decode } from './availability.consumer.js';
import { eventType } from './availability.contract.js';
const valid = {
  eventId: randomUUID(),
  version: 1,
  eventType,
  occurredAt: new Date().toISOString(),
  data: { itemId: 42, itemVersion: 1, isRemain: true },
};
test.each([
  { version: 2 },
  { eventType: 'other' },
  { eventId: 'bad' },
  { occurredAt: 'invalid' },
  { data: { ...valid.data, itemVersion: 0 } },
  { data: { ...valid.data, isRemain: 'true' } },
])('reject %j', (patch) => {
  expect(() => decode(Buffer.from(JSON.stringify({ ...valid, ...patch })))).toThrow();
});
test('invalid JSON is dead-lettered without processing', async () => {
  const instance = new AvailabilityConsumer(null as any, null as any);
  const channel = { ack: jest.fn(), nack: jest.fn() };
  const msg = { content: Buffer.from('{') };
  await instance.consume(channel as any, msg as any);
  expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  expect(channel.ack).not.toHaveBeenCalled();
});
test('ack follows transaction completion', async () => {
  const log: string[] = [];
  const db = {
    transaction: async (fn) => {
      await fn({ query: async () => [{}] });
      log.push('commit');
    },
  };
  const realtime = { emit: jest.fn() };
  const instance = new AvailabilityConsumer(db as any, realtime as any);
  await instance.consume({ ack: () => log.push('ack') } as any, { content: Buffer.from(JSON.stringify(valid)) } as any);
  expect(realtime.emit).toHaveBeenCalledWith('menu:item-availability-changed', { itemId: 42, isRemain: true });
  expect(log).toEqual(['commit', 'ack']);
});
