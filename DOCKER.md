# Docker deployment

The root `docker-compose.yml` includes the microservices stack from
`source/backend-microservice/compose.yaml` and adds both web apps, the customer
database and its migration job. Use Docker Compose 2.20.3 or newer. The API and both web apps are
bound to `127.0.0.1` by default; terminate HTTPS and route public traffic through
a reverse proxy on the host.

## Configure

1. Only for a new installation, copy `.env.example` to `.env`.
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
   `openssl rand -hex 32` for database passwords and JWT/Auth secrets. Also set unique values for
   both internal keys, RabbitMQ credentials and AUTH_SECRET.
4. Configure payment, SMTP, and object-storage values if those features are
   enabled. Keep `.env` private and never commit it.

Customer database passwords are inserted into a PostgreSQL URL; use URL-safe
characters (hex is suitable) or percent-encode reserved characters.

## Build and run

From the repository root:

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps -a
docker compose logs -f gateway identity catalog ordering payment customer-migrate
```

The gateway listens on host port 3000 by default. Admin uses 3001 and customer
uses 8080. Both web servers call http://gateway/api inside Docker. Set API_PORT
to change the gateway port (GATEWAY_PORT takes precedence). Rebuild both web
images after changing public URLs.

The root project uses the root .env and the dant project name. Stop any
standalone dant-ms stack using the same ports before starting it. Each project
has separate volumes. Existing monolith and dant-ms data are not imported.
PostgreSQL runs the service SQL scripts only on first initialization of empty
volumes. The customer migration job should exit with code 0 before customer-web
starts. Back up existing volumes before applying schema changes.

Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (12+ characters) for the first OWNER.
The identity-seed job skips existing owners, including disabled accounts.
Changing the seed password does not reset an existing password.
