-- Back up the catalog before upgrading. Never re-enable previously deleted items.
DO $$
BEGIN
  LOCK TABLE public.items IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema='public' AND table_name='items' AND column_name='deleted_at') THEN
    WITH removed AS (
      DELETE FROM public.items WHERE deleted_at IS NOT NULL RETURNING id
    ), versions AS (
      INSERT INTO catalog_item_versions(item_id, version)
      SELECT id, 1 FROM removed
      ON CONFLICT (item_id) DO UPDATE SET version = catalog_item_versions.version + 1
      RETURNING item_id, version
    ), events AS (
      SELECT gen_random_uuid() AS id, item_id, version FROM versions
    )
    INSERT INTO outbox_events(id, event_type, aggregate_id, payload)
    SELECT id, 'catalog.item.availability.changed', item_id,
           jsonb_build_object('eventId', id, 'eventType', 'catalog.item.availability.changed',
             'version', 1, 'occurredAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
             'data', jsonb_build_object('itemId', item_id, 'isRemain', false, 'itemVersion', version))
    FROM events;
    ALTER TABLE public.items DROP COLUMN deleted_at;
  END IF;
END $$;
