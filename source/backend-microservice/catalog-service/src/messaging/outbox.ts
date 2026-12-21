import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { eventType, type AvailabilityEvent } from './availability.contract.js';

export async function enqueueAvailability(manager: EntityManager, itemId: number, isRemain: boolean) {
  const [row] = await manager.query(
    'INSERT INTO catalog_item_versions(item_id,version) VALUES($1,1) ON CONFLICT(item_id) DO UPDATE SET version=catalog_item_versions.version+1 RETURNING version',
    [itemId],
  );
  const event: AvailabilityEvent = {
    eventId: randomUUID(),
    eventType,
    version: 1,
    occurredAt: new Date().toISOString(),
    data: { itemId, isRemain, itemVersion: Number(row.version) },
  };
  await manager.query('INSERT INTO outbox_events(id,event_type,aggregate_id,payload) VALUES($1,$2,$3,$4)', [
    event.eventId,
    eventType,
    itemId,
    JSON.stringify(event),
  ]);
}
