# Payment sessions and late receipts

A payment_transactions row identifies one checkout for a fixed set of order IDs. Ordering calculates the total and reserves each order for that payment ID. Changing the method creates a payment_attempts row under the same session. Each provider reference identifies an attempt. Keep the session ID and cancellation token in sessionStorage. A lost browser session does not release orders.

The customer has 15 minutes to pay. Ordering keeps the reservation for an additional two minutes to allow confirmation of an on-time payment. Cleanup runs asynchronously. The first eligible success wins under a transaction lock. A replay of the same receipt is idempotent. A second captured attempt or a late capture requires review. Check the provider receipt before issuing a refund. Record a confirmed refund against the attempt ID at POST /api/internal/refunds/:attemptId.

Payment writes the final result and outbox event atomically. Ordering records the outcome in checkout_results and releases only reservations owned by that payment ID. Background reconciliation checks delivery and flags rejected applications for review.

## Upgrade

Pause checkout creation, drain pending sessions and back up both databases. Stop the old workers. Apply each service's migrations/011-payment-sessions.sql on its own database after the preceding migrations. Check historical totals and IDs before restarting both services and enabling checkout. Keep the legacy_checkout archive until the migration has been verified.

## Regression test

Build both services. Create two empty disposable PostgreSQL databases named late_test and order_test on the same server. Set LATE_TEST_DATABASE_URL to the connection URL for late_test and run node test/late-payments.cjs from this directory. The test uses real service methods and PostgreSQL with simulated gateways and message delivery.
