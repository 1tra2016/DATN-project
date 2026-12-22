BEGIN;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;
COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';
CREATE TYPE public.order_cancellations_status_enum AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED',
    'DIRECT'
);
CREATE TYPE public.orders_payment_method_enum AS ENUM (
    'CASH',
    'TRANSFER',
    'VNPAY',
    'STRIPE'
);
CREATE TYPE public.orders_status_enum AS ENUM (
    'NEW',
    'PREPARING',
    'SERVED',
    'PAID',
    'CANCEL'
);
CREATE TYPE public.tables_status_enum AS ENUM (
    'AVAILABLE',
    'CLOSED',
    'OCCUPIED'
);
CREATE TABLE public.order_cancellations (
    id integer NOT NULL,
    order_id integer NOT NULL,
    status public.order_cancellations_status_enum NOT NULL,
    reason character varying(255) NOT NULL,
    requested_by_user_id integer NOT NULL,
    requested_by_name character varying(100) NOT NULL,
    decided_by_user_id integer,
    decided_by_name character varying(100),
    decision_reason character varying(255),
    requested_at timestamp without time zone DEFAULT now() NOT NULL,
    decided_at timestamp without time zone
);
CREATE SEQUENCE public.order_cancellations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.order_cancellations_id_seq OWNED BY public.order_cancellations.id;
CREATE TABLE public.order_items (
    order_id integer NOT NULL,
    item_id integer NOT NULL,
    quantity integer NOT NULL,
    price_at_order numeric(10,2) NOT NULL,
    note character varying(255),
    item_snapshot jsonb NOT NULL
);
CREATE TABLE public.orders (
    id integer NOT NULL,
    table_id uuid NOT NULL,
    tracking_code character varying(11) NOT NULL,
    status public.orders_status_enum DEFAULT 'NEW'::public.orders_status_enum NOT NULL,
    total_amount numeric(10,2) DEFAULT '0'::numeric NOT NULL,
    payment_method public.orders_payment_method_enum,
    cancel_reason character varying(255),
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    paid_at timestamp without time zone
);
CREATE SEQUENCE public.orders_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.orders_id_seq OWNED BY public.orders.id;
CREATE TABLE public.tables (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    mini_uuid character varying(10),
    name character varying(100) NOT NULL,
    capacity integer NOT NULL,
    status public.tables_status_enum DEFAULT 'AVAILABLE'::public.tables_status_enum NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.order_cancellations ALTER COLUMN id SET DEFAULT nextval('public.order_cancellations_id_seq'::regclass);
ALTER TABLE ONLY public.orders ALTER COLUMN id SET DEFAULT nextval('public.orders_id_seq'::regclass);
ALTER TABLE ONLY public.order_cancellations
    ADD CONSTRAINT "PK_618adbcca9d1812bff7c3e45962" PRIMARY KEY (id);
ALTER TABLE ONLY public.orders
    ADD CONSTRAINT "PK_710e2d4957aa5878dfe94e4ac2f" PRIMARY KEY (id);
ALTER TABLE ONLY public.tables
    ADD CONSTRAINT "PK_7cf2aca7af9550742f855d4eb69" PRIMARY KEY (id);
ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT "PK_ccaae5c30f7c857ec2ed5fd3881" PRIMARY KEY (order_id, item_id);
ALTER TABLE ONLY public.orders
    ADD CONSTRAINT "UQ_2db49e09e0f0475e2171a502e0f" UNIQUE (tracking_code);
ALTER TABLE ONLY public.tables
    ADD CONSTRAINT "UQ_672c2f353f696989bb92d5e799c" UNIQUE (name);
CREATE UNIQUE INDEX "UQ_tables_mini_uuid" ON public.tables USING btree (mini_uuid);
ALTER TABLE ONLY public.order_cancellations
    ADD CONSTRAINT "FK_0cc344da3fb6f2c43f4b5549d9a" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;
ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT "FK_145532db85752b29c57d2b7b1f1" FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.orders
    ADD CONSTRAINT "FK_3d36410e89a795172fa6e0dd968" FOREIGN KEY (table_id) REFERENCES public.tables(id) ON DELETE RESTRICT;
COMMIT;
