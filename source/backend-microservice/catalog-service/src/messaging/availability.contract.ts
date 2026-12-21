// Wire contract only. test/contract.cjs checks both independent builds for drift.
export const exchange = 'restaurant.events';
export const eventType = 'catalog.item.availability.changed';
export const routingKey = eventType + '.v1';
export const queue = 'ordering.catalog.availability.v1';
export const deadExchange = 'restaurant.dlx';
export const deadQueue = queue + '.dead';
export const queueArgs = {
  'x-queue-type': 'quorum',
  'x-dead-letter-exchange': deadExchange,
  'x-dead-letter-routing-key': queue,
  'x-dead-letter-strategy': 'at-least-once',
  'x-overflow': 'reject-publish',
  'x-delivery-limit': 5,
};
export interface AvailabilityEvent {
  eventId: string;
  eventType: typeof eventType;
  version: 1;
  occurredAt: string;
  data: { itemId: number; isRemain: boolean; itemVersion: number };
}
