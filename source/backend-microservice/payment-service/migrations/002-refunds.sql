BEGIN;
CREATE TABLE IF NOT EXISTS payment_refunds (
  id uuid PRIMARY KEY,
  payment_id uuid NOT NULL REFERENCES payment_transactions(id),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL CHECK (status IN ('REFUND_PENDING','REFUND_FAILED','REFUNDED')),
  reason varchar(255),
  reference varchar(100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_refunds_payment_id_unique ON payment_refunds(payment_id);
CREATE INDEX IF NOT EXISTS payment_refunds_status ON payment_refunds(status);
COMMIT;
