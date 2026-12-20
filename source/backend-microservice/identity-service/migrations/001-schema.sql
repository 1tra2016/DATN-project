BEGIN;
CREATE TYPE public.users_role_enum AS ENUM (
    'OWNER',
    'STAFF'
);
CREATE TABLE public.refresh_tokens (
    id character varying(36) NOT NULL,
    user_id integer NOT NULL,
    token_hash character varying(512) NOT NULL,
    expired_at timestamp without time zone NOT NULL,
    revoked_at timestamp without time zone
);
CREATE TABLE public.reset_password_tokens (
    id integer NOT NULL,
    email character varying NOT NULL,
    otp character varying(6) NOT NULL,
    expired_at timestamp without time zone NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE public.reset_password_tokens_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.reset_password_tokens_id_seq OWNED BY public.reset_password_tokens.id;
CREATE TABLE public.users (
    id integer NOT NULL,
    email character varying(100) NOT NULL,
    password_hash character varying(255) NOT NULL,
    role public.users_role_enum NOT NULL,
    full_name character varying(100) NOT NULL,
    phone character varying(20),
    is_active boolean DEFAULT true NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;
ALTER TABLE ONLY public.reset_password_tokens ALTER COLUMN id SET DEFAULT nextval('public.reset_password_tokens_id_seq'::regclass);
ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);
ALTER TABLE ONLY public.reset_password_tokens
    ADD CONSTRAINT "PK_6feef0f35ec9c3da0f22e64da16" PRIMARY KEY (id);
ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT "PK_7d8bee0204106019488c4c50ffa" PRIMARY KEY (id);
ALTER TABLE ONLY public.users
    ADD CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY (id);
ALTER TABLE ONLY public.reset_password_tokens
    ADD CONSTRAINT "UQ_0c2332a549e7a685bedcf6154b1" UNIQUE (email);
ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT "UQ_3ddc983c5f7bcf132fd8732c3f4" UNIQUE (user_id);
ALTER TABLE ONLY public.reset_password_tokens
    ADD CONSTRAINT "UQ_7b54e2f565a2bf616bfe59aee04" UNIQUE (otp);
ALTER TABLE ONLY public.users
    ADD CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE (email);
ALTER TABLE ONLY public.users
    ADD CONSTRAINT "UQ_a000cca60bcf04454e727699490" UNIQUE (phone);
ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT "FK_3ddc983c5f7bcf132fd8732c3f4" FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
COMMIT;
