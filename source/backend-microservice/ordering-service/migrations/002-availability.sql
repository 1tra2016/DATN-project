BEGIN;
CREATE TABLE IF NOT EXISTS processed_events (
  event_id uuid PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS item_availability (
  item_id integer PRIMARY KEY,
  version bigint NOT NULL CHECK(version > 0),
  is_remain boolean NOT NULL
);
COMMIT;
