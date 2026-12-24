import { PaymentTransaction } from './payment-transaction.entity.js';
import { PaymentAttempt } from './payment-attempt.entity.js';
import { PaymentRefund } from './payment-refund.entity.js';
import { PaymentOutboxEvent } from './payment-outbox-event.entity.js';

export const paymentEntities = [PaymentTransaction, PaymentAttempt, PaymentRefund, PaymentOutboxEvent];
