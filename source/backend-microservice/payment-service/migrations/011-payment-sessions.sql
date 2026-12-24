-- Run with old workers stopped. The migration refuses to lose unfinished work.
BEGIN;
CREATE SCHEMA IF NOT EXISTS legacy_checkout;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='payment_transactions' AND column_name='order_ids') THEN
  LOCK TABLE payment_transactions, payment_attempts, payment_outbox_events IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM payment_attempts) OR EXISTS (SELECT FROM payment_transactions WHERE status='PENDING') THEN
    RAISE EXCEPTION 'Drain pending payments and initialization attempts before upgrade';
  END IF;
  ALTER TABLE payment_transaction_orders SET SCHEMA legacy_checkout;
  ALTER TABLE payment_webhook_events SET SCHEMA legacy_checkout;
  ALTER TABLE payment_attempts SET SCHEMA legacy_checkout;
  ALTER TABLE payment_exceptions SET SCHEMA legacy_checkout;
  ALTER TABLE payment_refunds SET SCHEMA legacy_checkout;
  ALTER TABLE payment_transactions SET SCHEMA legacy_checkout;

  CREATE TABLE payment_transactions (
    id uuid PRIMARY KEY, order_ids integer[] NOT NULL DEFAULT '{}', table_id int, table_code varchar(10),
    amount numeric(12,2), single_order boolean NOT NULL DEFAULT false,
    status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','SUCCESS','CANCELLED','EXPIRED','FAILED')),
    successful_attempt_id uuid, created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes',
    release_at timestamptz NOT NULL DEFAULT now()+interval '17 minutes',
    paid_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (release_at >= expires_at), CHECK ((status='SUCCESS')=(successful_attempt_id IS NOT NULL))
  );
  CREATE INDEX sessions_due ON payment_transactions(release_at) WHERE status='PENDING';
  CREATE INDEX session_orders ON payment_transactions USING gin(order_ids);
  CREATE TABLE payment_attempts (
    id uuid PRIMARY KEY, payment_id uuid NOT NULL REFERENCES payment_transactions,
    provider text NOT NULL CHECK(provider IN ('CASH','TRANSFER','VNPAY','STRIPE')),
    amount numeric(12,2) NOT NULL CHECK(amount>0),
    gateway_transaction_no text, status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','SUCCESS','FAILED','EXPIRED','CANCELLED')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
    paid_at timestamptz, confirmed_at timestamptz, failure_reason text,
    exception_type text, review_status text NOT NULL DEFAULT 'NONE' CHECK(review_status IN ('NONE','REQUIRES_REVIEW','RESOLVED')),
    resolution text, resolved_at timestamptz, UNIQUE(payment_id,id)
  );
  ALTER TABLE payment_transactions ADD CONSTRAINT selected_attempt FOREIGN KEY (successful_attempt_id,id) REFERENCES payment_attempts(id,payment_id);
  CREATE UNIQUE INDEX attempt_receipt ON payment_attempts(provider,gateway_transaction_no)
    WHERE gateway_transaction_no IS NOT NULL AND status='SUCCESS';
  CREATE TABLE payment_refunds (
    id uuid PRIMARY KEY, attempt_id uuid NOT NULL UNIQUE REFERENCES payment_attempts,
    amount numeric(12,2) NOT NULL CHECK(amount>0), status text NOT NULL CHECK(status IN ('REFUND_PENDING','REFUND_FAILED','REFUNDED')),
    reason varchar(255), reference varchar(100), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
  );
  INSERT INTO payment_transactions(id,order_ids,table_id,table_code,amount,single_order,status,created_at,expires_at,release_at,paid_at,updated_at)
    SELECT id,ARRAY(SELECT order_id FROM legacy_checkout.payment_transaction_orders WHERE payment_transaction_id=p.id ORDER BY order_id),
    table_id,checkout_table_code,amount,single_order,
    CASE WHEN status::text IN ('SUCCESS','FAILED') THEN 'FAILED' WHEN status::text IN ('CANCELLED','SUPERSEDED') THEN 'CANCELLED' ELSE 'EXPIRED' END,
    created_at,expires_at,expires_at+interval '2 minutes',paid_at,updated_at FROM legacy_checkout.payment_transactions p;
  INSERT INTO payment_attempts(id,payment_id,provider,amount,gateway_transaction_no,status,created_at,expires_at,paid_at,confirmed_at,failure_reason,exception_type,review_status,resolution,resolved_at)
    SELECT p.id,p.id,p.provider::text,p.amount,p.gateway_transaction_no,
      CASE p.status::text WHEN 'SUCCEEDED_LATE' THEN 'SUCCESS' WHEN 'SUPERSEDED' THEN 'CANCELLED' ELSE p.status::text END,
      p.created_at,p.expires_at,p.paid_at,p.confirmed_at,p.failure_reason,e.exception_type,coalesce(e.status,'NONE'),e.resolution,e.resolved_at
    FROM legacy_checkout.payment_transactions p LEFT JOIN legacy_checkout.payment_exceptions e ON e.payment_id=p.id;
  UPDATE payment_transactions p SET status='SUCCESS',successful_attempt_id=p.id FROM legacy_checkout.payment_transactions old WHERE old.id=p.id AND old.status='SUCCESS';
  INSERT INTO payment_refunds SELECT id,payment_id,amount,status,reason,reference,created_at,updated_at FROM legacy_checkout.payment_refunds;
 END IF;
END $$;
COMMIT;
