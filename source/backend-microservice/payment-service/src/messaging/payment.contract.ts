// Wire contract only. test/contract.cjs checks both independent builds for drift.
export const exchange = 'restaurant.events';
export const success = 'payment.payment.succeeded', failure = 'payment.payment.failed';
export const review = 'payment.payment.requires_review';
export const routingKey = success + '.v1';
export const queue = 'ordering.payment.results.v1';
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

import { createHmac } from 'node:crypto';
import { isUUID } from 'class-validator';
export interface PaymentEvent {
 eventId:string; eventType:typeof success | typeof failure | typeof review; version:1; occurredAt:string;
 data:{paymentId:string;tableId:number;orderIds:number[];amount:number;method:string;currency:'VND'};
}
export function secret(){
 const key=process.env.PAYMENT_INTERNAL_KEY;
 if(!key || key.length<32) throw Error('Missing PAYMENT_INTERNAL_KEY');
 return key;
}
export function sign(event:PaymentEvent){
 const {paymentId,tableId,orderIds,amount,method,currency}=event.data;
 return createHmac('sha256',secret()).update(JSON.stringify([event.eventId,event.eventType,event.version,event.occurredAt,paymentId,tableId,orderIds,amount,method,currency])).digest('hex');
}
export function decode(content:Buffer):PaymentEvent{
 const e=JSON.parse(content.toString('utf8')), d=e?.data;
 if(e?.version!==1 || ![success,failure].includes(e.eventType) || !isUUID(e.eventId) || typeof e.occurredAt!=='string' || !Number.isFinite(Date.parse(e.occurredAt))
 || !isUUID(d?.paymentId)||(!Number.isSafeInteger(d.tableId)||d.tableId<1)||!Array.isArray(d.orderIds)||!d.orderIds.length||!d.orderIds.every((id:number)=>Number.isSafeInteger(id)&&id>0)
 || new Set(d.orderIds).size!==d.orderIds.length||d.currency!=='VND'||!Number.isFinite(d.amount)||d.amount<=0||!['CASH','TRANSFER','VNPAY','STRIPE'].includes(d.method)||e.signature!==sign(e))
 throw Error('Invalid payment event');
 return e;
}
