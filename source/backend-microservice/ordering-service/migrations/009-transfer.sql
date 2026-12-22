CREATE TABLE IF NOT EXISTS checkout_transfers (
  previous_id uuid PRIMARY KEY,
  payment_id uuid NOT NULL UNIQUE,
  method text NOT NULL,
  quote jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (previous_id <> payment_id)
);
