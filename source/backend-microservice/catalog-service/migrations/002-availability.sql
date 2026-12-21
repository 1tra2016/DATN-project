BEGIN;
CREATE TABLE IF NOT EXISTS catalog_item_versions (
  item_id integer PRIMARY KEY, version bigint NOT NULL CHECK (version > 0)
);
CREATE TABLE IF NOT EXISTS outbox_events (
  id uuid PRIMARY KEY,
  event_type text NOT NULL,
  aggregate_id integer NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','parked')),
  retry_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  last_error text
);
CREATE INDEX IF NOT EXISTS outbox_due ON outbox_events (available_at, created_at) WHERE status='pending';
COMMIT;
