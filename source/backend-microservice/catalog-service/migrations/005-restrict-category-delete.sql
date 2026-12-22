-- Upgrade existing databases. Fresh installs already use RESTRICT.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.items'::regclass
      AND conname = 'FK_0c4aa809ddf5b0c6ca45d8a8e80'
      AND confdeltype = 'n'
  ) THEN
    ALTER TABLE public.items
      DROP CONSTRAINT "FK_0c4aa809ddf5b0c6ca45d8a8e80",
      ADD CONSTRAINT "FK_0c4aa809ddf5b0c6ca45d8a8e80"
        FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE RESTRICT;
  END IF;
END $$;
