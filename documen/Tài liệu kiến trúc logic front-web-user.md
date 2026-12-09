# Kết quả khảo sát ban đầu — Web User Mobile

Phần này khảo sát riêng `frontend/user-mobile-web`. Không kết luận dựa trên Web Admin.

## 1. Những gì đã xác định chắc chắn

### Công nghệ quan trọng

| Nhóm | Công nghệ thực tế | Vai trò |
|---|---|---|
| Framework | React 19, React Router 8 | Component UI và routing |
| SSR | React Router SSR, cấu hình `ssr: true` | Render server rồi hydrate trên trình duyệt |
| Build | Vite 8, `@react-router/dev` | Development và build |
| Runtime | Agent-Native framework | Action, server API, application shell |
| Ngôn ngữ | TypeScript | Kiểu dữ liệu và validation |
| Styling | Tailwind CSS 4 | Mobile layout và theme |
| Component | Radix UI, Tabler Icons, Sonner | Dialog, sheet, icon và toast |
| Server state | TanStack React Query qua Agent-Native hooks | Caching, loading và refetch action |
| Realtime | Socket.IO Client | Theo dõi thay đổi trạng thái đơn |
| Validation | Zod | Validate response và request DTO |
| Database local Agent-Native | Drizzle ORM + PostgreSQL | Schema nội bộ của framework |
| Package manager | pnpm 10 | Quản lý dependency |
| Deploy | Netlify cấu hình SSR | Build và chạy serverless |
| Test | Vitest | Unit test/action test |

Căn cứ: `package.json`, `react-router.config.ts`, `vite.config.ts`.

## 2. Loại ứng dụng frontend

Ứng dụng là:

- **Mobile-first responsive web application**.
- **Server-Side Rendering (SSR) React application**.
- **Component-based frontend** chạy trong Agent-Native application shell.
- Chưa có bằng chứng là PWA đầy đủ.

Mặc dù có `manifest.json`, source chưa chứng minh manifest được liên kết, cũng không tìm thấy Service Worker, caching offline hoặc Add-to-Home-Screen logic.

Do đó, không nên kết luận đây là PWA chỉ dựa vào manifest.

## 3. Kiến trúc frontend

```mermaid
graph TD
    Browser["Trình duyệt điện thoại"] --> React["React Router SSR"]
    React --> Root["Root/Layout"]
    Root --> Home["HomeRoute /"]

    Home --> Screen["State điều hướng nội bộ"]
    Screen --> Scan["Gia nhập bàn bằng mã"]
    Screen --> Menu["Thực đơn"]
    Screen --> Cart["Giỏ hàng"]
    Screen --> Tracking["Theo dõi đơn"]
    Screen --> Orders["Đơn chưa thanh toán"]

    Home --> ActionQuery["Agent-Native useActionQuery"]
    Home --> ActionMutation["Agent-Native useActionMutation"]
    ActionQuery --> Actions["Customer actions"]
    ActionMutation --> Actions
    Actions --> ServerClient["customer-api.ts"]
    ServerClient --> Nest["NestJS REST API"]
    Nest --> DB[("PostgreSQL")]

    Home --> Socket["Socket.IO hook"]
    Socket --> Nest
```

Cách đọc: `HomeRoute` là màn hình chính; các biến `screen` chuyển giao diện nội bộ thay vì tạo route con cho từng bước. Các hook action gọi action server-side, action sau đó gọi NestJS bằng fetch. Socket.IO bổ sung realtime cho trạng thái đơn.

Căn cứ: `_index.tsx:95`, `_index.tsx:106`, `customer-api.ts`, `use-order-realtime.ts`.

## 4. Cấu trúc thư mục

```mermaid
graph TD
    Mobile["user-mobile-web/"] --> App["app/<br/>route, component, hooks"]
    Mobile --> Actions["actions/<br/>Agent-Native server actions"]
    Mobile --> Server["server/<br/>API adapter và server config"]
    Mobile --> Drizzle["drizzle/<br/>schema và migration"]
    Mobile --> Public["public/<br/>manifest và icon"]
    Mobile --> Config["cấu hình build/deploy"]

    App --> Routes["routes/_index.tsx"]
    App --> Layout["components/layout/Layout.tsx"]
    App --> Hooks["hooks/use-order-realtime.ts"]
    App --> UI["components/ui/"]

    Actions --> MenuAction["list-menu.ts"]
    Actions --> TableAction["get-customer-table.ts"]
    Actions --> OrderAction["create-order.ts"]
    Actions --> ActiveAction["list-active-table-orders.ts"]

    Server --> CustomerAPI["lib/customer-api.ts"]
    Server --> DTO["lib/customer-api.dto.ts"]
```

Source hiện sử dụng một route chính `/`. Route khác như chat-agent thuộc framework mẫu chưa có bằng chứng là Web Customer UI đang sử dụng.

## 5. Sitemap và màn hình thực tế

```mermaid
graph LR
    Root["/"] --> Join["Gia nhập bàn bằng mã"]
    Join --> Menu["Thực đơn"]
    Menu --> Cart["Giỏ hàng"]
    Cart --> Tracking["Theo dõi đơn vừa đặt"]
    Menu --> Orders["Đơn chưa thanh toán"]
    Orders --> Menu
    Tracking --> Menu
```

Không có URL riêng cho menu, cart hay tracking; các màn hình được chuyển bằng state `screen` trong component `của route chính`.

| Màn hình | Component/State | Chức năng |
|---|---|---|
| Gia nhập bàn | Màn hình đầu/URL `tableId` | Nhập mã bàn hoặc tiếp tục bàn đã xác thực qua QR |
| Thực đơn | `screen = "menu"` | Tìm kiếm, lọc category, xem món, thêm giỏ hàng |
| Giỏ hàng | `screen = "cart"` | Tăng/giảm, ghi chú, tính tổng, đặt món |
| Theo dõi đơn | `screen = "tracking"` | Hiển thị mã đơn, trạng thái realtime và món đã đặt |
| Đơn chưa thanh toán | `screen = "orders"` | Xem đơn theo bàn và tổng chưa thanh toán |

## 6. Luồng QR và gia nhập bàn

Khách gia nhập bàn bằng QR hoặc nhập mã `TB` + 8 ký tự. Cả hai cách
dùng endpoint công khai `GET /api/tables/join/:miniUuid`. Backend tra
mã bàn; mã không hợp lệ hoặc bàn `CLOSED` trả lỗi, còn bàn `AVAILABLE`
hoặc `OCCUPIED` được chuyển hướng đến
`CUSTOMER_APP_URL/?tableId=<UUID nội bộ>`. Web User Mobile đọc UUID từ
URL rồi lấy thông tin bàn để mở thực đơn. Khách không cần đăng nhập.

Ứng dụng không cần QR reader nội bộ: camera của thiết bị mở URL được
mã hóa trong QR. Web Admin lấy ảnh PNG từ Backend; ảnh chứa URL
`PUBLIC_API_BASE_URL/tables/join/:miniUuid`.

```mermaid
flowchart TD
    Guest["Quét QR hoặc nhập mã"] --> Join["GET /api/tables/join/:miniUuid"]
    Join --> Validate["Backend xác thực mã và trạng thái"]
    Validate --> Redirect["302 CUSTOMER_APP_URL/?tableId=UUID"]
    Redirect --> Load["Mobile lấy thông tin bàn"]
    Load --> Menu["Hiển thị thực đơn"]
```

`GET /api/tables/:id` cung cấp thông tin bàn sau redirect. Endpoint tạo
QR `GET /api/tables/:miniUuid/qr` được giới hạn cho `OWNER`/`STAFF`;
endpoint join dành cho khách là public.

## 7. Luồng đặt món

```mermaid
sequenceDiagram
    actor Guest as Khách hàng
    participant UI as MobileRoute
    participant Action as Agent-Native Actions
    participant Adapter as customer-api.ts
    participant Nest as NestJS
    participant DB as PostgreSQL
    participant Socket as Socket.IO /orders

    Guest->>Nest: Quét QR hoặc nhập miniUuid
    Nest->>DB: Tìm bàn và kiểm tra trạng thái
    Nest-->>UI: 302 CUSTOMER_APP_URL/?tableId=UUID
    UI->>Action: get-customer-table(tableId)
    Action->>Adapter: GET /tables/:id
    Adapter->>Nest: Lấy thông tin bàn
    Nest-->>UI: Table UUID, name, capacity, status

    UI->>Action: list-menu()
    Action->>Adapter: GET /customer/items
    Adapter->>Nest: Forward request
    Nest-->>UI: MenuItem có category, price, stock

    Guest->>UI: Thêm món, số lượng, ghi chú
    UI->>UI: Tính cartCount và total ở frontend
    Guest->>UI: Nhấn Đặt món
    UI->>Action: create-order(tableId, items)
    Action->>Adapter: POST /orders
    Adapter->>Nest: Forward request
    Nest->>DB: Validate bàn, món, giá và lưu order
    Nest-->>UI: trackingCode, tableId, status, totalAmount

    UI->>UI: Lưu placed order và chuyển màn theo dõi
    Nest->>Socket: order:status-changed
    Socket-->>UI: Cập nhật trạng thái theo tracking room
```

Căn cứ: `create-order.ts`, `placeCustomerOrder`, `_index.tsx:218`.

Frontend không tính `totalAmount` bằng dữ liệu từ backend để lưu đơn. Sau khi đặt, frontend hiển thị `result.totalAmount`, nhưng khi dùng lại danh sách đơn từ backend, giá từng dòng được tính từ `priceAtOrder`.

Backend xác nhận table tồn tại, item tồn tại, stock và số lượng hợp lệ. Frontend chỉ chặn giỏ rỗng, số lượng giảm đến 0 và món `isRemain = false`.

## 8. Component và hierarchy

```mermaid
graph TD
    Root["Root/Layout"] --> AppLayout["Layout component"]
    AppLayout --> Home["HomeRoute"]

    Home --> ScanSection["Scan/table selection"]
    Home --> MenuSection["Menu section"]
    Home --> CartSection["Cart section"]
    Home --> TrackingSection["Tracking section"]
    Home --> OrdersSection["Orders section"]
    Home --> TableDialog["Table search dialog"]

    MenuSection --> MenuCard["Menu item card"]
    MenuSection --> CategoryFilter["Category buttons"]
    MenuSection --> MenuSearch["Search input"]
    MenuSection --> CartButton["Fixed cart button"]

    CartSection --> CartCard["Cart line card"]
    CartSection --> QuantityControl["+ / - quantity"]
    CartSection --> NoteInput["Note input"]

    OrdersSection --> OrderCard["Active order card"]
    TrackingSection --> StatusCard["Status card"]
```

Các UI primitive nằm trong `app/components/ui`. Tuy route chính đã sử dụng một số UI low-level, phần lớn giao diện hiện nằm trực tiếp trong `_index.tsx`, chưa được tách thành component nghiệp vụ riêng.

## 9. State Management

| Nhóm dữ liệu | Nơi lưu | Cách tồn tại |
|---|---|---|
| Màn hình hiện tại | React `useState` | Mất khi reload |
| Table UUID/name/status | React `useState` | Mất khi reload |
| Giỏ hàng | React `useState` | Mất khi reload |
| Ghi chú món | React `useState` trong CartLine | Mất khi reload |
| Đơn vừa đặt | React `useState` | Mất khi reload |
| Menu/tables/active orders | TanStack React Query action hook | Cache theo session runtime |
| Trạng thái realtime | React `useState` trong custom hook | Theo vòng đời socket |
| Tìm kiếm menu/bàn | React `useDeferredValue` và `useState` | Tại client |

Không tìm thấy localStorage/sessionStorage cho giỏ hàng hoặc bàn trong phần UI customer.

Các chức năng tăng/giảm/xóa:

- Thêm món: tăng quantity nếu món đã có.
- Giảm quantity: loại dòng khỏi giỏ khi quantity <= 0.
- Ghi chú: lưu trong từng `CartLine`.
- Tổng tiền: tính bằng `item.price * quantity`.

Căn cứ: `_index.tsx:126`, `_index.tsx:158`, `_index.tsx:207`.

## 10. API Integration

Các action customer:

| Action | HTTP | Endpoint NestJS | Mục đích |
|---|---|---|---|
| `get-customer-table` | GET | `/api/tables/:id` | Lấy bàn đã được xác thực qua QR/mã |
| `list-menu` | GET | `/api/customer/items` | Lấy thực đơn |
| `create-order` | POST | `/api/orders` | Tạo đơn ẩn danh |
| `list-active-table-orders` | GET | `/api/customer/tables/:tableId/orders` | Lấy đơn chưa thanh toán theo bàn |

API adapter nằm ở `customer-api.ts`. Nó:

- Đọc `API_BASE_URL` từ environment server.
- Thêm timeout 10 giây.
- Parse JSON.
- Validate response bằng Zod.
- Chuyển HTTP status thành `CustomerApiError`.
- Đọc menu theo nhiều trang, tối đa 20 trang và tối đa 100 món/trang.

Giao tiếp frontend không dùng fetch trực tiếp trong phần route chính; route dùng Agent-Native action hooks, action server mới gọi NestJS.

## 11. Realtime

Hook realtime tại `use-order-realtime.ts`.

- Kết nối namespace `${origin}/orders`.
- Tự reconnect.
- Gửi `join-order-tracking` cho mỗi tracking code.
- Nhận `order:status-changed`.
- Validate payload bằng Zod.
- Chỉ cập nhật trạng thái khi tracking code nằm trong danh sách đang theo dõi.
- Tránh xử lý trùng trạng thái bằng `lastStatuses`.

Realtime kích hoạt khi:

- Bàn đã được chọn.
- Bàn không ở trạng thái CLOSED.
- Screen là `tracking` hoặc `orders`.
- Có ít nhất một tracking code.

```mermaid
sequenceDiagram
    participant UI as Mobile
    participant Hook as useOrderRealtime
    participant Socket as Socket.IO /orders
    participant Nest as NestJS Realtime

    UI->>Hook: enabled + tableId + trackingCodes
    Hook->>Socket: io(/orders)
    Socket-->>Hook: connect
    loop Mỗi trackingCode
        Hook->>Socket: join-order-tracking
    end
    Nest->>Socket: order:status-changed
    Socket-->>Hook: trackingCode, status
    Hook->>Hook: Validate Zod và lọc trackingCode
    Hook->>UI: onStatusChanged
    UI->>UI: Cập nhật order hoặc refetch active orders
```

Không thấy xác thực access token khi kết nối socket. Server gateway hiện cho phép client gửi tracking code để join phòng.

## 12. PWA và Mobile-first

### Có bằng chứng

- Viewport mobile tại `root.tsx:24`.
- `mobile-web-app-capable`.
- Theme color.
- Apple mobile web app metadata.
- Layout giới hạn chiều rộng `430px`.
- Sử dụng `min-h-dvh`, safe-area padding và viewport phone.
- Các màn hình dùng card, fixed bottom action, dialog bottom-sheet.

### Chưa có bằng chứng đầy đủ

- Manifest chưa được link trong source.
- Không tìm thấy service worker.
- Không tìm thấy offline cache.
- Không tìm thấy push notification.
- Không tìm thấy install prompt.

Vì vậy nên mô tả ở khóa luận là **mobile-first responsive web app**; PWA chỉ có yếu tố manifest/metadata nhưng chưa chứng minh triển khai PWA hoàn chỉnh.

## 13. Những kiến thức cần nắm để bảo vệ khóa luận

- React component và React state.
- React Router SSR và hydration.
- Agent-Native action/action hook.
- TanStack React Query loading/cache/refetch.
- Zod schema và response validation.
- Server-side API adapter.
- REST request/response và timeout.
- Giỏ hàng trong memory.
- Socket.IO namespace và room.
- UUID bàn và QR Ordering.
- Phân biệt UI-only QR, link QR và QR được scan.
- PWA Manifest/Service Worker.

## 14. Các điểm cần khảo sát thêm

1. Có route hoặc file nào đọc tham số QR/UUID từ URL không; source hiện chưa tìm thấy.
2. QR được admin sinh dưới dạng gì: file `TableCard.tsx` đang đặt giá trị QR là `table.id`. Nếu báo cáo kết nối QR, cần xác nhận QR đó dẫn khách đến URL nào.
3. Giỏ hàng có nên lưu localStorage hay sessionStorage trong tính năng tương lai; hiện không lưu.
4. Màn hình customer có auth hay không; source hiện không thấy login/register.
5. Drizzle `menu_items`, `orders`, `order_items` có thực sự được dùng cho customer UI không; hiện customer actions gọi NestJS, còn `list-orders` đọc Drizzle riêng.
6. Manifest có được framework tự đăng hay chỉ là file public chưa liên kết không.
7. `CLOSED` bàn bị chặn ở frontend; nghiệp vụ closed/occupied cuối cùng vẫn do backend xác nhận.