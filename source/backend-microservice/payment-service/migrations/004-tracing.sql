ALTER TABLE payment_outbox_events ADD COLUMN IF NOT EXISTS trace_context jsonb;
ALTER TABLE payment_transactions ADD COLUMN IF NOT EXISTS receipt_context jsonb;
