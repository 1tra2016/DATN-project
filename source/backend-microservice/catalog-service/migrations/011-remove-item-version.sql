-- Availability changes are now delivered directly by Menu Service.
ALTER TABLE public.items DROP COLUMN IF EXISTS version;
