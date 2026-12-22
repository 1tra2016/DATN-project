BEGIN;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS version bigint NOT NULL DEFAULT 0 CHECK (version >= 0);
DO $$
BEGIN
  IF to_regclass('public.catalog_item_versions') IS NOT NULL THEN
    UPDATE public.items AS i SET version = v.version
    FROM public.catalog_item_versions AS v
    WHERE i.id = v.item_id AND i.version < v.version;
    DROP TABLE public.catalog_item_versions;
  END IF;
END $$;
COMMIT;
