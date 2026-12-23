-- Retain historical rows outside the live schema. Never discard a populated table.
DO $$
BEGIN
  IF to_regclass('public.outbox_events') IS NOT NULL THEN
    LOCK TABLE public.outbox_events IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.outbox_events) THEN
      CREATE SCHEMA IF NOT EXISTS legacy_menu;
      ALTER TABLE public.outbox_events SET SCHEMA legacy_menu;
    ELSE
      DROP TABLE public.outbox_events;
    END IF;
  END IF;
END $$;
