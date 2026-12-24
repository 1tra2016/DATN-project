# K6 performance tests

## Extracted system and business flow

- **Backend:** NestJS/TypeScript modular monolith in `source/backend`; it is not a Spring Boot service.
- **Frontends:** separate admin web and customer mobile web applications under `source/frontend`. The customer adapter calls the public menu, table-detail, active-table-orders and payment-method APIs; the admin order service polls the order board for kitchen/cashier views and uses staff checkout APIs.
- **Database:** PostgreSQL via TypeORM. Tables have UUID IDs; orders and menu items have integer IDs. Orders store order items, price snapshots, a total, a status and a public tracking code.
- **Authentication/authorization:** a global JWT guard protects routes unless the controller/handler has `@Public()`. Role guards apply where `@Roles()` is declared. Login returns an access token and sets a refresh-token cookie. Staff/owner test scenarios use the access token as a Bearer token.
- **Realtime:** Socket.IO namespace `/orders`; the gateway accepts `join-order-tracking` with `{ "trackingCode": "..." }`. Backend events include `order:new`, `order:status-changed`, `table:status-changed`, and `menu:item-availability-changed`. The generated scripts exercise HTTP APIs, not Socket.IO.

```mermaid
flowchart LR
  Customer[Customer mobile web] -->|Public REST /api| API[NestJS backend]
  Staff[Admin / staff web] -->|JWT Bearer REST /api| API
  Customer <-->|Socket.IO /orders<br/>tracking room| API
  Staff <-->|Socket.IO /orders<br/>order and table events| API
  API -->|TypeORM| DB[(PostgreSQL)]
  API -->|Payment integration| Gateway[VNPay / optional Stripe]
```

The order state machine found in `OrdersService` is:

```mermaid
stateDiagram-v2
  [*] --> NEW: Customer POST /api/orders
  NEW --> PREPARING: Staff PATCH status
  PREPARING --> SERVED: Staff PATCH status
  SERVED --> PAID: Staff checkout
  NEW --> CANCEL
  PREPARING --> CANCEL
  SERVED --> CANCEL
  PAID --> [*]
  CANCEL --> [*]
```

`POST /api/orders` creates the order and its initial items in one request. There is **no separate add-items endpoint** in the source. Amounts are calculated server-side from current menu prices and quantities. A table becomes occupied when an order is created and is released when its active orders are terminal.

Likely high-traffic candidates inferred from frontend usage (not production telemetry) are `GET /api/customer/items` (customer menu load), `GET /api/orders?limit=100` (admin kitchen/cashier board), `GET /api/tables` (admin table board), and customer order tracking/active-table-order reads. Socket.IO status events reduce the need for repeated order status polling on the customer tracking view.

The SRS describes a static table QR journey. Backend source includes `GET /api/tables/join/{miniUuid}` and table UUID lookup, while the checked-in customer UI also supports selecting/entering a table ID. Order-test setup accepts a table mini-UUID through `TABLE_CODE` (or a non-UUID `TABLE_ID`) and resolves it against the authenticated `GET /api/tables` list to obtain the internal UUID required by order APIs. It does not treat the mini-UUID as a UUID path parameter.

## Discovered API inventory

The checked-in OpenAPI document contains **63 operations across 49 paths**. Access below follows backend guards/decorators, not Swagger's security declaration alone (some `@Public()` routes inherit a controller-level Swagger Bearer annotation).

| Area | Method and path | Access |
|---|---|---|
| Health | `GET /api` | Public |
| Authentication | `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/password/verify-otp`, `POST /api/auth/password/forgot` | Public |
| Authentication | `POST /api/auth/logout`, `GET /api/auth/profile`, `PATCH /api/auth/profile`, `POST /api/auth/password/verify-password` | JWT |
| Staff/users | `POST /api/users`, `GET /api/users`, `GET /api/users/{id}`, `PATCH /api/users/{id}`, `DELETE /api/users/{id}`, `PATCH /api/users/toggle-activate/{id}` | JWT, OWNER |
| Categories | `GET /api/categories` | Public |
| Categories | `POST /api/categories`, `GET /api/categories/{id}`, `PATCH /api/categories/{id}`, `DELETE /api/categories/{id}` | JWT, OWNER |
| Admin menu | `POST /api/items`, `GET /api/items`, `GET /api/items/{id}`, `PATCH /api/items/{id}`, `DELETE /api/items/{id}`, `PATCH /api/items/{id}/availability` | JWT, OWNER |
| Customer menu | `GET /api/customer/items`, `GET /api/customer/items/{id}` | Public |
| Tables | `POST /api/tables`, `PATCH /api/tables/{id}`, `DELETE /api/tables/{id}` | JWT, OWNER |
| Tables | `GET /api/tables` | JWT, STAFF or OWNER |
| Tables | `GET /api/tables/join/{miniUuid}` | Public (redirect) |
| Tables | `GET /api/tables/{miniUuid}/qr` | JWT, STAFF or OWNER |
| Tables | `GET /api/tables/{id}` | Public |
| Tables | `PATCH /api/tables/{id}/toggle-status` | JWT, STAFF or OWNER (both roles are declared on the handler) |
| Orders | `POST /api/orders`, `GET /api/orders/track/{trackingCode}`, `GET /api/customer/tables/{tableId}/orders` | Public |
| Orders | `GET /api/orders`, `GET /api/orders/cancellation-requests/pending`, `POST /api/orders/{id}/cancellation-requests`, `POST /api/orders/{id}/cancellation-requests/{requestId}/decision`, `GET /api/orders/{id}`, `PATCH /api/orders/{id}/status` | JWT, STAFF or OWNER |
| Payments | `POST /api/payments/checkout-table/{tableId}`, `POST /api/payments/checkout-orders`, `POST /api/payments/staff/checkout`, `POST /api/payments/staff/checkout/{paymentId}/cancel`, `POST /api/payments/{id}/pay` | JWT, STAFF or OWNER |
| Payments | `GET /api/payments/bank-list`, `GET /api/payments/customer/methods`, `POST /api/payments/customer/checkout`, `GET /api/payments/customer/stripe-return`, `POST /api/payments/stripe/webhook`, `GET /api/payments/customer/vnpay-return`, `GET /api/payments/vnpay-ipn`, `GET /api/payments/vnpay-return` | Public |
| Uploads | `POST /api/uploads/presigned-url` | JWT, OWNER |
| Reports | `GET /api/reports/revenue`, `GET /api/reports/bestsellers`, `GET /api/reports/revenue/trend/week`, `GET /api/reports/revenue/trend/month` | JWT, OWNER |

### Request/response and validation facts used by these tests

- `GET /api` returns the plain text `Hello World!` with HTTP 200.
- `GET /api/customer/items?page=1&limit=20` returns `{ success, message, data: { items, page, limit, total, totalPages } }`. `limit` is an integer from 1 to 100. Items expose `id`, `price`, and `isRemain`; test order items are selected only from the in-stock results.
- `POST /api/auth/login` takes `{ "email": "...", "password": "..." }`; email must be valid and password at least six characters. Success is HTTP 200 with `data.accessToken`; invalid credentials return 401.
- `GET /api/tables?status=AVAILABLE` requires JWT and returns an envelope whose `data` is a table array. `GET /api/tables/{id}` is public and returns the table envelope. A test table must not be CLOSED.
- `POST /api/orders` takes `{ "tableId": "<UUID>", "items": [{ "itemId": 1, "quantity": 1, "note": "optional" }] }`. `tableId` must be a UUID; `items` must contain at least one entry; `itemId` and `quantity` must be integers; quantity is at least 1; optional note is at most 255 characters. A successful order returns HTTP 201 and a success envelope; the service creates status `NEW`, tracking code, item price snapshots and `totalAmount`. Invalid/closed table or invalid/out-of-stock items produce an error (normally 400 or 404).
- `PATCH /api/orders/{id}/status` takes `{ "status": "PREPARING" | "SERVED" | "PAID" | "CANCEL" }` and returns HTTP 200 on success. Allowed forward transitions are `NEW → PREPARING → SERVED → PAID`; `PAID` requires a payment method when using this route. The generated lifecycle uses the cashier endpoint for the paid transition instead.
- `POST /api/payments/checkout-orders` takes `{ "tableId": "<UUID>", "orderIds": [1], "paymentMethod": "CASH" }`. It requires an authenticated STAFF/OWNER, at least one integer order ID, UUID table ID and a valid payment-method enum. A successful checkout returns HTTP 200 with paid order data.
- For the lifecycle and mixed payment branch, the test makes a **cashier CASH checkout** after a test order reaches `SERVED`. This exercises the real settlement API without depending on live VNPay/Stripe credentials or charging an external payment gateway.
- Staff management is OWNER-only. `POST /api/users` accepts `email`, `role`, `fullName`, and optional `phone`; the backend generates a random initial password and stores only its hash. The user sets their password through the login-page forgot-password flow. `PATCH /api/users/{id}` accepts only `role`, `fullName`, `phone`, and `isActive`; email/password fields are not accepted. Updating the authenticated user's own record through this endpoint is rejected; profile updates remain separate.

## Test scenarios and exact endpoints called

| Script | Endpoints called | Reason for selection |
|---|---|---|
| `smoke.js` | `GET /api`, `GET /api/customer/items`, `GET /api/categories`, `GET /api/payments/customer/methods` | Small public health/menu/catalog/payment-capability check; validates status, response content and sub-500 ms responses. |
| `menu-load.js` | setup and load: `GET /api/customer/items?page={n}&limit=100` | Public, paginated menu API; cycles through actual returned pages under 20 VUs for two minutes. |
| `order-load.js` | setup: `GET /api/customer/items`; `GET /api/tables?status=AVAILABLE` or `GET /api/tables/{id}`; `POST /api/auth/login` only when staff credentials are needed to discover a table. Load: `POST /api/orders` | Sends schema-valid orders using discovered in-stock item IDs, table UUID, random quantities and checks the server-calculated total. Ramps from 10 to 50 VUs. |
| `order-lifecycle.js` | setup: `POST /api/auth/login`, `GET /api/customer/items`, `GET /api/tables?status=AVAILABLE` or `GET /api/tables/{id}`. Per transaction: `POST /api/orders`, `PATCH /api/orders/{id}/status` (PREPARING then SERVED), `POST /api/payments/checkout-orders`, `GET /api/orders/track/{trackingCode}` | Covers real create → prepare → serve → cash-settle → track flow, carrying IDs/tracking code from responses and validating each transition and final total/status. |
| `mixed-workload.js` | setup: `POST /api/auth/login`, `GET /api/customer/items`, `GET /api/tables?status=AVAILABLE` or `GET /api/tables/{id}`. Runtime: menu branch `GET /api/customer/items`; table branch `GET /api/tables?status=AVAILABLE`; order branch `POST /api/orders`; payment branch also calls `PATCH /api/orders/{id}/status` and `POST /api/payments/checkout-orders` | 50 VUs for five minutes. Random branch selection gives 60% menu reads, 20% table reads, 15% creates and 5% create-and-settle payment journeys. The payment branch creates its own served order so it does not depend on unrelated pre-existing payable orders. |

The invalid `/api/customer/tables` path in the original smoke test was removed; there is no such route. The supported customer table-related operations are `GET /api/tables/{id}`, `GET /api/tables/join/{miniUuid}`, and `GET /api/customer/tables/{tableId}/orders`.

## Running

Run from the repository root with k6 installed:

```powershell
$env:BASE_URL = "http://localhost:3000"
k6 run source\performance-tests\smoke.js
k6 run source\performance-tests\menu-load.js
```

Each script uses `handleSummary()` to write a human-readable HTML report at the end of the run. Open the generated report in a browser:

| Test | HTML report |
|---|---|
| Smoke | `source/performance-tests/results/smoke-report.html` |
| Menu load | `source/performance-tests/results/menu-load-report.html` |
| Order load | `source/performance-tests/results/order-load-report.html` |
| Order lifecycle | `source/performance-tests/results/order-lifecycle-report.html` |
| Mixed workload | `source/performance-tests/results/mixed-workload-report.html` |

K6's live progress remains visible in the terminal. Each HTML report uses the same compact layout and shows total requests, error rate, average response time, p95 response time, and checks pass rate. Each run replaces that test's previous report. Do not add `--out json=...`; that option records every metric sample and creates a large raw JSON file.

`BASE_URL` is the backend origin (the scripts append `/api`); it defaults to `http://localhost:3000`. For order tests, set `TABLE_CODE` to a table's mini-UUID (for example `TB3UN82AQB`) and provide staff credentials, or set `TABLE_ID` to the table's internal UUID. If neither is set, the setup discovers an AVAILABLE table using the authenticated table-list API:

```powershell
$env:AUTH_EMAIL = "owner@restaurant.com"
$env:AUTH_PASSWORD = "Owner@123"
$env:TABLE_CODE = "TB3UN82AQB"
$env:ITEM_ID = "in-stock-item-integer-id"
k6 run source\performance-tests\order-load.js
k6 run source\performance-tests\order-lifecycle.js
k6 run source\performance-tests\mixed-workload.js
```

`order-lifecycle.js` and `mixed-workload.js` require a STAFF or OWNER account because order status and cashier checkout are protected. `order-load.js` requires staff credentials when using `TABLE_CODE`, when no table selector is provided, or when discovering an AVAILABLE table. It can run without credentials only when `TABLE_ID` contains an internal table UUID. For compatibility, a non-UUID value in `TABLE_ID` is also treated as a mini-UUID. `ITEM_ID`, when supplied, must identify an item present and in stock in the public customer menu; otherwise an in-stock item is selected randomly.

Order scenarios **write persistent orders**. Lifecycle/mixed tests also settle them and alter table occupancy. Use a dedicated test database/table and non-production credentials. The backend has no order cleanup endpoint, so these scripts intentionally do not delete data.

All scripts apply the shared thresholds `http_req_failed: rate<0.01`, `http_req_duration: p(95)<500`, and `checks: rate>0.99`. K6's standard summary reports request throughput, average duration, p95 and failed-request rate; order scripts also report a transaction/order success rate.
