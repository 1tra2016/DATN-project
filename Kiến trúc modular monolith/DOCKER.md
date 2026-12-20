# Docker deployment

The root `docker-compose.yml` builds and runs the NestJS API, admin web, customer
web, and their persistent PostgreSQL databases. The API and both web apps are
bound to `127.0.0.1` by default; terminate HTTPS and route public traffic through
a reverse proxy on the host.

## Configure

1. Copy `.env.example` to `.env`.
2. Set the public HTTPS origins and API URL:
   - `PUBLIC_API_BASE_URL`: public API URL including `/api`.
   - `ADMIN_APP_URL` and `CUSTOMER_APP_URL`: public app origins.
     `CUSTOMER_APP_URL` is used by the backend for QR-code redirects. Do not
     set it as `BETTER_AUTH_URL` for local Compose runs; leave the auth URL
     unset so the framework can infer it from the request. If framework
     account auth is intentionally enabled on a public deployment, configure
     `BETTER_AUTH_URL` with that deployment's absolute public HTTPS URL.
   - `NEXT_PUBLIC_API_URL` and `VITE_API_BASE_URL`: public API URL including
     `/api`; these are embedded in the frontend images during build.
   - `CORS_ORIGIN`: comma-separated admin and customer origins, without paths.
     The browser calls the customer API directly, so the customer origin must
     match exactly. For example, `localhost` and `127.0.0.1` are different
     origins; use the same hostname in the browser URL, `VITE_API_BASE_URL`, and
     `CORS_ORIGIN`.
3. Generate unique secrets and passwords. For example, use
   `openssl rand -hex 32` for database passwords and JWT/Auth secrets. Set a
   strong `SEED_ADMIN_PASSWORD`; it is used only when the backend database has
   no users.
4. Configure payment, SMTP, and object-storage values if those features are
   enabled. Keep `.env` private and never commit it.

Customer database passwords are inserted into a PostgreSQL URL; use URL-safe
characters (hex is suitable) or percent-encode reserved characters.

## Build and run

From the repository root:

```powershell
Copy-Item .env.example .env
# Edit .env and fill in the required values.
docker compose config
docker compose up --build -d
docker compose ps
docker compose logs -f backend customer-migrate
```

The customer database migrations run once before the customer web starts. The
backend seed is idempotent and runs when the API container starts. Host ports
default to API `3000`, admin `3001`, and customer web `8080`; override the
`*_PORT` values if needed.

`docker compose down` stops and removes containers but preserves database
volumes. `docker compose down -v` also deletes both databases and their data.

## Production limitations

This is a production-image Compose stack, not a complete managed production
platform: configure TLS, DNS, firewalling, backups, monitoring, and secret
management in your host/reverse proxy environment. The backend currently has
TypeORM `synchronize: true` and no migration-based schema deployment; its
schema may be changed automatically at startup. Do not use this setup against
an existing production database until backend migrations and a reviewed
backup/restore process are in place.

The customer app uses its own PostgreSQL database and runs its checked-in
Drizzle/framework release migrations before startup.
