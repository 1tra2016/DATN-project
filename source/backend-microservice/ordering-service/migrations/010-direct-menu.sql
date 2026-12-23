-- Retain historical rows outside the live schema. Never discard a populated table.
DO $$
BEGIN
  IF to_regclass('public.item_availability') IS NOT NULL THEN
    LOCK TABLE public.item_availability IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.item_availability) THEN
      CREATE SCHEMA IF NOT EXISTS legacy_menu;
      ALTER TABLE public.item_availability SET SCHEMA legacy_menu;
    ELSE
      DROP TABLE public.item_availability;
    END IF;
  END IF;
END $$;
