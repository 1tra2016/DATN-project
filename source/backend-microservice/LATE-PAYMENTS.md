# Late payments

Deploy Ordering before Payment. Apply payment-service/migrations/003-late-payments.sql to existing payment databases before starting the new Payment version. Local setup and fresh Compose volumes include it.

Each payment_transactions row represents one attempt. payment_attempts is only a temporary reservation recovery journal. Overlapping order IDs share transaction-scoped advisory locks. A verified receipt while Ordering is unavailable remains PENDING with confirmed_at until the worker checks the reservation. Expiry uses the receipt time. An existing SUCCESS remains final.

SUCCEEDED_LATE records a receipt that cannot be applied automatically. Inspect GET /api/internal/refunds/reviews with x-payment-key on Payment. The payment.reviews.v1 RabbitMQ queue carries signed payment.payment.requires_review.v1 notifications for a separate reconciliation consumer. Ordering never consumes them. The database is the authoritative review list.

Verify the provider receipt and any other pending checkout before refunding. The worker asks Stripe to expire overlapping open sessions during review and checks the response. VNPay sessions remain pending until a callback or expiry. No automatic provider refund is issued. After confirming a full refund, POST /api/internal/refunds/:paymentId with x-payment-key and JSON containing status REFUNDED, amount and reference. The worker releases only that payment's reservation. Other open reviews continue to block checkout.

Run node test/late-payments.cjs after building Payment with LATE_TEST_DATABASE_URL pointing to an empty disposable PostgreSQL database named late_test. Provider, Ordering and broker calls are simulated.
