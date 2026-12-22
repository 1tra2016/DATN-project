DO $$
BEGIN
 IF EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='payment_transactions' AND column_name='table_id' AND data_type='uuid') THEN
  LOCK TABLE payment_transactions IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM payment_transactions) THEN
    RAISE EXCEPTION 'Table ID conversion requires an empty payment_transactions table';
  END IF;
  ALTER TABLE payment_transactions ALTER COLUMN table_id TYPE integer USING NULL::integer;
 END IF;
END $$;
