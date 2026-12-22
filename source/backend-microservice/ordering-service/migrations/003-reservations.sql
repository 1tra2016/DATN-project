BEGIN;
CREATE TABLE IF NOT EXISTS checkout_reservations (
 order_id int PRIMARY KEY REFERENCES orders(id), payment_id uuid NOT NULL, method text NOT NULL,
 amount numeric(12,2) NOT NULL, created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS checkout_payment ON checkout_reservations(payment_id);
CREATE TABLE IF NOT EXISTS checkout_results(payment_id uuid PRIMARY KEY, event_id uuid UNIQUE NOT NULL, succeeded boolean NOT NULL, order_ids int[] NOT NULL);
COMMIT;
