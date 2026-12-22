BEGIN;
CREATE TYPE public.payment_transactions_provider_enum AS ENUM (
    'CASH', 'TRANSFER', 'VNPAY',
    'STRIPE'
);
CREATE TYPE public.payment_transactions_status_enum AS ENUM (
    'PENDING',
    'SUCCESS',
    'FAILED'
);
CREATE TABLE public.payment_transaction_orders (
    payment_transaction_id uuid NOT NULL,
    order_id integer NOT NULL
);
CREATE TABLE public.payment_transactions (
    id uuid NOT NULL,
    provider public.payment_transactions_provider_enum NOT NULL,
    status public.payment_transactions_status_enum DEFAULT 'PENDING'::public.payment_transactions_status_enum NOT NULL,
    table_id uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    single_order boolean NOT NULL DEFAULT false,
    gateway_transaction_no character varying(100),
    failure_reason character varying(255),
    paid_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.payment_transaction_orders
    ADD CONSTRAINT "PK_950f7bcfe587c525a1b2e6c1d7f" PRIMARY KEY (payment_transaction_id, order_id);
ALTER TABLE ONLY public.payment_transactions
    ADD CONSTRAINT "PK_d32b3c6b0d2c1d22604cbcc8c49" PRIMARY KEY (id);
CREATE INDEX "IDX_766db716a2c0d66fc6289abb2f" ON public.payment_transaction_orders USING btree (payment_transaction_id);
CREATE INDEX "IDX_a3650f9eb7609879b411e34132" ON public.payment_transaction_orders USING btree (order_id);
CREATE INDEX "IDX_payment_transactions_status_expiry" ON public.payment_transactions USING btree (status, expires_at);
ALTER TABLE ONLY public.payment_transaction_orders
    ADD CONSTRAINT "FK_766db716a2c0d66fc6289abb2f3" FOREIGN KEY (payment_transaction_id) REFERENCES public.payment_transactions(id) ON UPDATE CASCADE ON DELETE CASCADE;
CREATE TABLE payment_webhook_events(provider text, external_id text, payment_id uuid NOT NULL REFERENCES payment_transactions, received_at timestamptz DEFAULT now(), PRIMARY KEY(provider,external_id));
CREATE TABLE payment_attempts(id uuid PRIMARY KEY, started_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX payment_gateway_unique ON payment_transactions(provider,gateway_transaction_no) WHERE gateway_transaction_no IS NOT NULL AND status='SUCCESS';
CREATE TABLE payment_outbox_events (
  id uuid PRIMARY KEY,
  event_type text NOT NULL,
  aggregate_id uuid UNIQUE NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','parked')),
  retry_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz, published_at timestamptz,
  last_error text
);
CREATE INDEX IF NOT EXISTS outbox_due ON payment_outbox_events (available_at, created_at) WHERE status='pending';
CREATE TABLE IF NOT EXISTS payment_refunds (
  id uuid PRIMARY KEY,
  payment_id uuid NOT NULL REFERENCES payment_transactions(id),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL CHECK (status IN ('REFUND_PENDING','REFUND_FAILED','REFUNDED')),
  reason varchar(255),
  reference varchar(100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_refunds_payment_id_unique ON payment_refunds(payment_id);
CREATE INDEX IF NOT EXISTS payment_refunds_status ON payment_refunds(status);
COMMIT;
