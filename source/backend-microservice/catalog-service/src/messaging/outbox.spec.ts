import { randomUUID } from 'node:crypto';
import { backoff, OutboxPublisher } from './outbox.publisher.js';
import { enqueueAvailability } from './outbox.js';
import { eventType } from './availability.contract.js';

test('outbox uses the transaction manager and increments per-item version', async () => {
  const manager = { query: jest.fn().mockResolvedValueOnce([{ version: '8' }]) };
  await enqueueAvailability(manager as any, 7, false);
  const [id, type, itemId, payload] = manager.query.mock.calls[1][1];
  expect([type, itemId]).toEqual([eventType, 7]);
  expect(JSON.parse(payload)).toMatchObject({ eventId: id, eventType, version: 1, data: { itemId: 7, itemVersion: 8, isRemain: false } });
});
test('backoff capped at one minute', () => expect([0, 1, 2, 10].map(backoff)).toEqual([1, 2, 4, 60]));
function fixture() {
  const row = { id: randomUUID(), payload: { eventType }, retry_count: 2 };
  const query = jest.fn().mockResolvedValueOnce([row]);
  const publisher = new OutboxPublisher({ transaction: (fn) => fn({ query }) } as any);
  const publish = jest.fn();
  Object.assign(publisher, { channel: { publish } });
  return { publisher, query, publish, row };
}
test('mark published only after confirm', async () => {
  const { publisher, query, publish } = fixture();
  let resolve!: () => void;
  publish.mockReturnValue(new Promise<void>((done) => (resolve = done)));
  const task = publisher.publishOne();
  await Promise.resolve();
  expect(publish.mock.calls[0][3]).toMatchObject({ persistent: true, mandatory: true });
  expect(query).toHaveBeenCalledTimes(1);
  resolve();
  await task;
  expect(query.mock.calls[1][0]).toContain("status='published'");
});
test.each(['nack', 'returned'])('reschedule %s', async (mode) => {
  const { publisher, query, publish, row } = fixture();
  if (mode === 'nack') publish.mockRejectedValue(new Error('nack'));
  else publish.mockImplementation(() => Object.assign(publisher, { returned: row.id }));
  await publisher.publishOne();
  expect(query.mock.calls[1][0]).toContain('retry_count+1');
  expect(query.mock.calls[1][1][1]).toBe(4);
});
