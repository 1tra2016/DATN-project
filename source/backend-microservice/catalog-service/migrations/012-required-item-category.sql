-- Keep the existing FK with ON DELETE RESTRICT. Never guess a category for old rows.
ALTER TABLE public.items ALTER COLUMN category_id SET NOT NULL;
