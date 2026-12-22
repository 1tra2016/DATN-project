import { carrier } from './trace.js';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { eventType, type AvailabilityEvent } from './availability.contract.js';

export async function enqueueAvailability(manager: EntityManager, itemId: number, isRemain: boolean, itemVersion: number) {
  if (!Number.isSafeInteger(itemVersion) || itemVersion < 1) throw new Error('Invalid item version');
  const event: AvailabilityEvent = {
    eventId: randomUUID(),
    eventType,
    version: 1,
    occurredAt: new Date().toISOString(),
    data: { itemId, isRemain, itemVersion },
  };
  await manager.query('INSERT INTO outbox_events(id,event_type,aggregate_id,payload,trace_context) VALUES($1,$2,$3,$4,$5)', [
    event.eventId,
    eventType,
    itemId,
    JSON.stringify(event), carrier(),
  ]);
}
