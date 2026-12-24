BEGIN;

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS item_name text;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'order_items'::regclass
      AND attname = 'item_snapshot' AND NOT attisdropped
  ) THEN
    IF EXISTS (
      SELECT 1 FROM order_items
      WHERE jsonb_typeof(item_snapshot->'name') IS DISTINCT FROM 'string'
         OR (item_name IS NOT NULL AND item_name IS DISTINCT FROM item_snapshot->>'name')
    ) THEN
      RAISE EXCEPTION 'Cannot migrate order_items: missing, invalid, or conflicting snapshot name';
    END IF;

    UPDATE order_items SET item_name = item_snapshot->>'name' WHERE item_name IS NULL;
    ALTER TABLE order_items DROP COLUMN item_snapshot;
  END IF;
END $$;

ALTER TABLE order_items ALTER COLUMN item_name SET NOT NULL;
COMMIT;
