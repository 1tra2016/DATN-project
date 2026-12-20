# Bếp Nhà

Ứng dụng web di động giúp khách gia nhập bàn bằng QR hoặc mã bàn, xem thực
đơn và đặt món trực tiếp tại nhà hàng. Thực đơn, bàn và đơn hàng được kết nối
với backend nhà hàng qua các endpoint dành cho khách.

## Develop locally

```bash
cp .env.example .env
corepack enable
pnpm install
pnpm dev
```

Customers use the ordering flow as guests; they do not need an Agent-Native
account. The customer page calls the backend's public customer endpoints
directly. The backend continues to require authentication for staff and
administrative endpoints.

Set backend `PUBLIC_API_BASE_URL` to the public restaurant backend base URL,
including `/api` (`http://localhost:3000/api` for local development), and set
`CUSTOMER_APP_URL` to the customer app origin (`http://localhost:8080` locally).
The backend uses these values to generate each table's QR URL and redirect
customers after validating the table code. For production, both URLs must be
reachable from the customer's device.

Customers can select one or more served orders and pay online using an enabled
provider (currently VNPay). The provider return is handled at the customer app
origin and verified by the backend before order statuses are updated. Cash
payment only displays instructions to visit the cashier; the customer app does
not mark cash orders as paid.

Set `API_BASE_URL` to the restaurant backend base URL, including `/api`
(`http://localhost:3000/api` for local development). Set
`VITE_API_BASE_URL` to that backend URL as well. The browser client removes
the `/api` path and connects to the Socket.IO `/orders` namespace (for example,
`http://localhost:3000/orders`); it does not connect to `/api/orders`.
Configure the backend CORS origin to allow the mobile web app's origin
(scheme, host, and port), not the backend URL. Use the actual origin printed by
`pnpm dev`; `localhost` also needs to be replaced with a host reachable from a
physical phone. The manual table-code form uses `VITE_API_BASE_URL` to open the
same backend join endpoint encoded in the QR.

## Project layout

- `app/`: routes and UI components
- `actions/`: operations shared by the UI and the app's agent
- `server/`: server plugins and the database client
- `drizzle/`: schema and migrations; start with `drizzle/START_HERE.md`

Framework docs: [agent-native.com/docs](https://agent-native.com/docs?utm_source=github&utm_medium=referral&utm_content=fusion-starter-readme).
