# Kết quả khảo sát ban đầu — Web Admin

Phần này tập trung lập bản đồ kiến trúc và luồng hoạt động của `frontend/admin-web`. Không khảo sát ứng dụng mobile.

## 1. Những gì đã xác định chắc chắn

### Công nghệ nền tảng

| Nhóm | Công nghệ thực tế | Vai trò |
|---|---|---|
| Framework | Next.js 16.2.9, React 19.2.4 | App Router, Server Component, Client Component |
| Ngôn ngữ | TypeScript 5, strict mode | Type-checking và mô hình hóa dữ liệu |
| Styling | Tailwind CSS 4, shadcn-style components | Layout và component UI |
| Component | shadcn/Base UI, Radix-related primitives | Dialog, sidebar, dropdown, button, table |
| Icon | Lucide React | Biểu tượng giao diện |
| Data table | TanStack React Table 8 | Cấu hình cột, render bảng |
| Chart | Recharts 3 | Biểu đồ doanh thu |
| Authentication | Auth.js/NextAuth beta với Credentials provider | Session, JWT, refresh access token |
| HTTP | `fetch` tự đóng gói | Gọi REST NestJS |
| Realtime | Socket.IO Client 4 | Nhận sự kiện đơn hàng, bàn, món |
| Notification | Sonner | Thông báo thành công/thất bại |
| QR | Backend `qrcode` | Web Admin tải PNG QR cho mã bàn công khai qua API có xác thực |
| Test | Chưa khai báo test script trong package | Không có Jest/Vitest/VitScreen được cấu hình cho admin |

Căn cứ: `package.json`, `tsconfig.json`, `globals.css`.

## 2. Kiến trúc frontend

Web Admin đang sử dụng **App Router của Next.js kết hợp kiến trúc theo feature**, nhưng chưa thuần túy theo một mô hình duy nhất.

- Route nằm trong `src/app/`.
- Giao diện nghiệp vụ nằm trong `src/components/features/`.
- Component dùng chung nằm trong `src/components/ui/` và `src/components/layout/`.
- Gọi backend tập trung trong `src/services/`.
- Kiểu dữ liệu nằm trong `src/types/`.
- Reusable hooks nằm trong `src/hooks/`.
- HTTP/API và Socket.IO wrapper nằm trong `src/lib/`.

Phân loại gần đúng:

- **Next.js App Router Architecture**: chia layout, page và route group.
- **Feature-based Component Organization**: bàn, menu, order, staff, dashboard được gom theo tính năng.
- **Server/Client Component Hybrid**: layout/page server gọi auth và prefetch API; feature tương tác dùng `"use client"`.

```mermaid
graph TD
    Root["RootLayout"] --> Admin["(admin) layout"]
    Root --> Staff["(staff) layout"]
    Root --> Auth["(auth) layout"]
    Root --> Profile["/profile"]
    Root --> Test["/test-order"]

    Admin --> Dashboard["/dashboard"]
    Admin --> Orders["/orders"]
    Admin --> List["/list"]
    Admin --> Menu["/menu"]
    Admin --> Tables["/tables"]
    Admin --> Staffs["/staffs"]

    Staff --> Select["/select-role"]
    Staff --> Kitchen["/kitchen"]
    Staff --> Cashier["/cashier"]
    Staff --> PaymentReturn["/cashier/payment-return"]

    Auth --> Login["/login"]
```

Căn cứ: `app/layout.tsx`, `(admin)/layout.tsx` và `(staff)/layout.tsx`.

## 3. Cấu trúc thư mục

```mermaid
graph TD
    Src["src/"] --> App["app/<br/>Next.js routes/layout"]
    Src --> Components["components/<br/>UI và feature components"]
    Src --> Services["services/<br/>REST API integration"]
    Src --> Hooks["hooks/<br/>custom React hooks"]
    Src --> Lib["lib/<br/>API, socket, constants, helpers"]
    Src --> Types["types/<br/>TypeScript data models"]
    Src --> Auth["auth.ts + proxy.ts<br/>authentication middleware"]
    Src --> Styles["styles/<br/>theme và Tailwind CSS"]

    Components --> Features["features/<br/>dashboard, menu, orders..."]
    Components --> Layout["layout/<br/>sidebar, header"]
    Components --> UI["ui/<br/>shadcn/Base UI"]
```

## 4. Kiến trúc route

```mermaid
graph LR
    Login["/login"] -->|"OWNER"| Dashboard["/dashboard"]
    Login -->|"STAFF"| Select["/select-role"]

    Select --> Kitchen["/kitchen"]
    Select --> Cashier["/cashier"]

    Dashboard --> Reports["Dashboard/report"]
    Sidebar["Admin sidebar"] --> Orders["/orders"]
    Sidebar --> Categories["/list"]
    Sidebar --> Menu["/menu"]
    Sidebar --> Tables["/tables"]
    Sidebar --> Staffs["/staffs"]

    Header["Header"] --> Profile["/profile"]
    Header --> Logout["Đăng xuất"]
```

### Danh sách màn hình thực tế

| Nhóm | Route | Thành phần | Chức năng chính |
|---|---|---|---|
| Đăng nhập | `/login` | Server Action, form | Đăng nhập, quên mật khẩu |
| Tổng quan | `/dashboard` | DashboardPage | Lọc thời gian, doanh thu, món bán chạy, biểu đồ |
| Danh mục | `/list` | `CategoryList` | CRUD danh mục, tìm kiếm, phân trang client |
| Menu | `/menu` | `MenuPage`, `useMenuItems` | CRUD món, upload ảnh, trạng thái còn/hết hàng |
| Bàn | `/tables` | `TablesBoard`, `TableCard` | CRUD bàn, thay đổi trạng thái, tạo/tải QR |
| Đơn hàng | `/orders` | `OrdersPage`, `useOrders` | Lịch sử, lọc, tìm kiếm, xem chi tiết |
| Nhân viên | `/staffs` | `StaffsPage`, `useStaffs` | CRUD tài khoản, khóa/mở khóa |
| Bếp | `/kitchen` | `KitchenBoard` | Danh sách đơn chuẩn bị, chuyển sang SERVED |
| Thu ngân | `/cashier` | `CashierBoard` | Kanban đơn, hủy, thanh toán bàn/đơn |
| Thông tin tài khoản | `/profile` | `ProfileForm` | Cập nhật profile, đổi mật khẩu |
| VNPay return | `/cashier/payment-return` | `PaymentReturnClient` | Xác minh và hiển thị kết quả thanh toán |
| Chọn phân hệ | `/select-role` | Card điều hướng | Chọn Bếp hoặc Thu ngân |
| Test/demo | `/test-order` | `TestOrderPage` | Giả lập đặt món và theo dõi realtime |

Route test không được đưa vào navigation chính. Cần xác nhận đây là màn hình hỗ trợ kiểm thử hay tính năng còn tồn tại.

Căn cứ route: `sidebar.tsx`, các file trong `app/`.

## 5. Component Architecture

```mermaid
graph TD
    Page["Route Page"] --> Layout["Admin/Staff Layout"]
    Page --> Feature["Feature Component"]

    Feature --> Dialog["Dialog/Form"]
    Feature --> Table["DataTable"]
    Feature --> Filter["Filter/Search"]
    Feature --> Hook["Custom Hook"]

    Hook --> Session["useSession"]
    Hook --> Service["API Service"]
    Hook --> Local["useState/useEffect"]
    Hook --> Socket["Socket Hook"]

    Table --> TanStack["@tanstack/react-table"]
    Dialog --> BaseUI["Base UI / shadcn Dialog"]
```

Các custom hook quan trọng:

- `useMenuItems`: tải menu, phân trang, tìm kiếm, lọc, CRUD và realtime.
- `useOrders`: tải lịch sử đơn theo server-side query.
- `useStaffs`: tìm kiếm, lọc, phân trang và quản lý user.
- `useOrderSocket`: đăng ký `order:new` và `order:status-changed`.
- `useRealtime`: lắng nghe một event theo tên.

Căn cứ: `useMenuItems.ts`, `useOrders.ts`, `useStaffs.ts`.

## 6. Quản lý trạng thái

Không có Redux, Zustand hoặc TanStack Query trong source admin.

| Loại state | Cách thực hiện |
|---|---|
| State giao diện | `useState` trong page, feature và dialog |
| State đăng nhập | Auth.js session/JWT |
| Dữ liệu server | Fetch trong `useEffect` hoặc Server Component |
| Tìm kiếm/lọc/phân trang | State local, một số tham số đồng bộ với URL |
| Form | State local trong từng dialog/form |
| Data cache | Không thấy cache library; chỉ cache session và local React state |
| Realtime | Socket.IO cập nhật hoặc xóa item trong state |
| Thông báo | Sonner toast |

Menu, đơn hàng và nhân viên dùng query server-side. Danh mục tải toàn bộ rồi lọc/phân trang client-side. Bàn tải tất cả rồi lọc theo state và query filter ở URL.

```mermaid
flowchart LR
    UI["User action"] --> Hook["Custom hook / component"]
    Hook --> Service["API service"]
    Service --> Wrapper["fetch API wrapper"]
    Wrapper --> Nest["NestJS backend"]
    Nest -->|"JSON envelope"| Wrapper
    Wrapper --> Mapper["Mapper / normalize"]
    Mapper --> State["React state"]
    State --> UI
```

Căn cứ: `api.ts`, `menu.service.ts`, `order.service.ts`.

## 7. Tích hợp backend

HTTP được đóng gói trong `api.ts`.

- Server Component dùng `apiWithToken(session.accessToken)`.
- Client Component dùng `apiClient`.
- Request mặc định có `credentials: 'include'`.
- Khi có access token, wrapper thêm `Authorization: Bearer`.
- Body được JSON hóa.
- 4xx/5xx được chuyển thành `ApiError`.
- Lỗi 401 ở browser gọi NextAuth `signOut()` và chuyển về `/login?error=locked`.

| Feature frontend | API backend |
|---|---|
| Login/profile/password | `/auth/*` |
| Nhân viên | `/users` |
| Danh mục | `/categories` |
| Món ăn | `/items`, `/customer/items` |
| Upload ảnh | `/uploads/presigned-url` |
| Bàn | `/tables`, `/tables/:id/toggle-status` |
| Đơn | `/orders`, `/orders/:id/status` |
| Thanh toán | `/payments/checkout-table`, `/payments/checkout-orders`, `/payments/:id/pay`, `/payments/vnpay-return` |
| Báo cáo | `/reports/revenue`, `/reports/bestsellers`, `/reports/revenue/trend/*` |

Ví dụ ảnh upload: frontend gọi backend để nhận presigned URL, sau đó gửi ảnh bằng HTTP PUT trực tiếp lên object storage. `ImageUploader.tsx`

## 8. Authentication và Authorization

Auth.js dùng Credentials Provider.

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant UI as /login
    participant Auth as Auth.js
    participant Nest as NestJS Auth
    participant Session as Auth.js JWT

    User->>UI: Email + password
    UI->>Auth: signIn credentials
    Auth->>Nest: POST /auth/login
    Nest-->>Auth: accessToken + refresh cookie
    Auth->>Nest: GET /auth/profile
    Nest-->>Auth: id, role, profile
    Auth->>Session: Lưu role, accessToken, refreshToken
    Auth-->>UI: Redirect /
    UI->>UI: proxy.ts điều hướng theo role
```

Căn cứ: `auth.ts`, `proxy.ts`.

- `proxy.ts` chuyển user chưa đăng nhập về `/login`.
- `STAFF` bị chuyển khỏi các route owner trong danh sách `ownerOnly`.
- Owner được phép vào màn hình nhân viên thông qua header.
- STAFF có thể chọn màn hình Bếp hoặc Thu ngân.
- Frontend chỉ kiểm soát hiển thị và điều hướng; backend vẫn được coi là nơi kiểm tra quyền thật.
- Access token được refresh trong callback JWT khi sắp hết hạn.
- Refresh token lấy từ Set-Cookie của backend và lưu trong JWT Auth.js.

## 9. Realtime Communication

Frontend kết nối tới namespace `/orders` của backend.

```mermaid
sequenceDiagram
    participant Table as TablesBoard
    participant Board as Bếp / Thu ngân
    participant Socket as Socket.IO /orders
    participant Nest as NestJS Realtime
    participant DB as PostgreSQL

    Board->>Socket: Kết nối namespace /orders
    Nest->>Socket: order:new
    Socket-->>Board: orderId
    Board->>Nest: GET /orders/:id
    Nest->>DB: Đọc chi tiết order
    Nest-->>Board: Order đầy đủ
    Board->>Board: Cập nhật state React

    Nest->>Socket: order:status-changed
    Socket-->>Board: orderId + status
    Board->>Board: Cập nhật hoặc xóa khỏi board

    Nest->>Socket: table:status-changed
    Socket-->>Table: tableId + status
    Table->>Table: Cập nhật card bàn
```

Các event hiện tìm thấy:

- `order:new`
- `order:status-changed`
- `table:status-changed`
- `menu:item-availability-changed`
- `join-order-tracking` ở trang test-order

Căn cứ: `useOrderSocket.ts`, `realtime gateway source backend`, `TablesBoard.tsx`.

## 10. UI/UX và Responsive

- Layout owner dùng sidebar thu gọn được.
- Layout nhân viên dùng header đơn giản, không có sidebar.
- Dữ liệu lớn dùng bảng `DataTable`, dialog, sheet và pagination.
- Dashboard dùng card và Recharts.
- Bếp sử dụng lưới 4 cột, tối đa 8 thẻ đơn.
- Thu ngân sử dụng board ba cột trạng thái và hai tab Đơn hàng/Bàn.
- Có loading state khi tải lần đầu.
- Một số bảng giữ dữ liệu cũ nhưng làm mờ trong lần reload tiếp theo.
- Empty state dùng text “Không có…”.
- Error state chủ yếu dùng Sonner toast hoặc thông báo text.
- Mobile được xử lý bằng component sidebar và class responsive Tailwind, nhưng chưa đủ căn cứ để đánh giá một quy trình responsive hoàn chỉnh.

Cách xử lý lỗi backend tập trung ở `errors.ts`, có mapping `errorCode` sang thông báo tiếng Việt và fallback theo message.

## 11. Những điểm cần xác nhận thêm

1. Trang `/test-order` có thể là trang hỗ trợ test hay màn hình sản phẩm; không thấy link điều hướng chính.
2. Backend chưa whitelist `isRemain` trong query món, trong khi frontend gửi trường này khi lọc menu.
3. `CategoriesService.load()` gọi `/categories` mà không truyền token; backend cho phép public route.
4. Có hai cách kết nối socket: singleton hook và kết nối socket trực tiếp trong bảng bàn/menu test.
5. Proxy owner route hiện không liệt kê `/list`; route này có thể chỉ được backend/route bảo vệ gián tiếp.
6. Chưa có test cụ thể trong package script của Web Admin.
7. Chưa xác nhận dự án có sử dụng Next.js Server Action ở nơi khác ngoài login không.
8. Chưa xác nhận socket có cần auth hay socket payload có thể bị lạm dụng hay không.

## 12. Kiến thức frontend cần nắm để bảo vệ khóa luận

- Next.js App Router và Server/Client Component.
- Next.js Layout, Route Group, dynamic route và navigation.
- Auth.js session strategy, JWT callback và refresh flow.
- Protected route/proxy và phân biệt frontend với backend authorization.
- REST API, HTTP status, interceptor tương đương trong wrapper fetch.
- React state, custom hook và server state.
- TanStack Table.
- Server-side pagination/filter/sorting.
- Socket.IO namespace, event, listener và cleanup.
- Tailwind CSS và component reuse.
- Presigned upload flow.
- Data mapping và type safety.

## 13. Thứ tự nên khảo sát tiếp

1. Xác nhận danh sách route và nhóm quyền truy cập.
2. Đối chiếu từng service frontend với controller backend.
3. Vẽ luồng đăng nhập/refresh/logout hoàn chỉnh.
4. Vẽ luồng realtime bếp, thu ngân và bàn.
5. Vẽ luồng thanh toán VNPay.
6. Phân tích component hierarchy cho menu, order, cashier.
7. Kiểm tra build/lint và runtime UI nếu môi trường được cung cấp.
8. Sau đó mới viết nội dung báo cáo hoàn chỉnh.