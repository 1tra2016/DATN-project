## Bản đồ tích hợp vòng đầu

**Kết luận chính:** đây là một hệ thống có ba ứng dụng được phát triển và triển khai riêng, nhưng **Backend NestJS là trung tâm xử lý dữ liệu nghiệp vụ nhà hàng**. Hai frontend gọi backend độc lập qua HTTP; giao tiếp realtime dùng Socket.IO. Có thêm một điểm cần làm rõ: Web User Mobile cũng chứa một cơ sở dữ liệu Agent-Native/Drizzle với một số bảng và action riêng.

Lưu ý về tài liệu: lượt này có tài liệu khảo sát Web Admin `Tài liệu kiến trúc logic front-web-admin.md`. Phần Backend và Mobile dưới đây được đối chiếu từ source trong repository và các khảo sát trước trong cuộc trò chuyện.

### Sơ đồ kiến trúc hiện thấy trong source

```mermaid
flowchart LR
    Staff[Quản trị viên / Nhân viên]
    Customer[Khách hàng]

    Admin[Web Admin<br/>Next.js]
    Mobile[Web User Mobile<br/>React Router SSR<br/>Agent-Native actions]

    Backend[Backend NestJS<br/>REST API + Socket.IO]
    RestaurantDB[(PostgreSQL nghiệp vụ<br/>TypeORM)]
    MobileDB[(DB riêng của Mobile/framework<br/>Drizzle: PGlite hoặc PostgreSQL)]

    Staff --> Admin
    Customer --> Mobile

    Admin -->|HTTP /api<br/>Bearer JWT| Backend
    Admin <-->|Socket.IO /orders| Backend

    Mobile -->|Action phía server gọi REST<br/>các API customer công khai| Backend
    Mobile <-->|Socket.IO /orders<br/>theo dõi trạng thái đơn| Backend

    Backend -->|TypeORM| RestaurantDB
    Mobile -.->|Một action đọc dữ liệu local| MobileDB
```

Sơ đồ thể hiện các kết nối được tìm thấy trong source; chưa xác nhận domain, hạ tầng production hay việc hai cấu hình PostgreSQL có dùng chung máy chủ vật lý hay không. NestJS nạp các module trong cùng ứng dụng và cấu hình TypeORM/PostgreSQL tại `app.module.ts`; tiền tố `/api` được đặt trong `main.ts`.

### Ba ứng dụng kết nối với nhau thế nào?

| Thành phần | Giao tiếp | Trách nhiệm thấy được trong source |
|---|---|---|
| Web Admin | REST `/api/...` và Socket.IO `/orders` | Gọi API quản trị; nhận sự kiện đơn hàng, trạng thái bàn và tình trạng còn món. |
| Web User Mobile | Các action phía server gọi REST; trình duyệt kết nối Socket.IO `/orders` | Gia nhập bàn bằng QR/mã, lấy menu và đơn đang hoạt động, gửi đơn; nhận thay đổi trạng thái đơn. |
| Backend NestJS | REST controllers, Socket.IO Gateway, TypeORM | Xác thực/phân quyền API, xử lý nghiệp vụ và đọc/ghi PostgreSQL nhà hàng. |

Các URL API của Admin dựa trên cấu hình trong `constants.ts`, còn wrapper HTTP xử lý bearer token trong `api.ts`. Mobile dùng `customer-api.ts` làm adapter REST; các action như `list-menu.ts` gọi adapter này và kiểm tra dữ liệu bằng Zod.

Hai frontend **không dùng hoàn toàn cùng endpoint**. Admin chủ yếu gọi API quản trị, ví dụ `/items`, `/tables` và `/orders`; Mobile dùng các API công khai như `/tables/join/:miniUuid`, `/tables/:id`, `/customer/items`, `/customer/tables/:id/orders` và `POST /orders`. Backend không còn cung cấp danh sách bàn công khai; khách xác định bàn qua QR hoặc nhập mã. Các controller phía khách được đánh dấu `@Public()`, chẳng hạn `item-customer.controller.ts` và `orders.controller.ts`.

### Luồng đơn hàng xuyên hệ thống

1. Khách mở QR hoặc nhập mã bàn; backend xác thực và chuyển hướng ứng dụng đến đúng bàn. Mobile lấy menu từ API công khai; giỏ hàng được quản lý trong giao diện.
2. Khi khách đặt món, action `create-order.ts` gửi `tableId`, các món và số lượng đến `POST /api/orders`.
3. Backend tính và lưu đơn trong PostgreSQL; sau khi tạo đơn, backend phát sự kiện `order:new`.
4. Admin nhận sự kiện để cập nhật màn hình vận hành.
5. Mobile tham gia room theo tracking code và nhận `order:status-changed` khi trạng thái đơn đổi.

Phía backend, phát sự kiện sau khi tạo đơn được thể hiện trong `orders.service.ts`; Gateway khai báo namespace `/orders` và sự kiện tham gia room trong `realtime.gateway.ts`. Mobile lắng nghe sự kiện trạng thái trong `use-order-realtime.ts`; Admin lắng nghe `order:new` và `order:status-changed` trong `useOrderSocket.ts`.

**QR cần ghi nhận đúng theo source:** giao diện Mobile hiện cho khách chọn bàn; chưa thấy luồng đọc QR bằng camera hoặc lấy `tableId` từ URL. Vì vậy, không nên mô tả “quét QR tự động chọn bàn” như tính năng đã xác nhận. Đây là điểm cần đối chiếu với yêu cầu triển khai thực tế.

### Xác thực và dữ liệu

- **Admin:** Auth.js đăng nhập qua `/auth/login` của NestJS, lấy profile, rồi dùng access token để gọi API được bảo vệ. Cấu hình thể hiện trong `auth.ts`; backend đăng ký JWT và role guards toàn cục trong `app.module.ts`.
- **Khách đặt món:** các action đặt món hiện gọi API công khai và không gửi JWT backend. Backend dùng `@Public()` để cho phép các endpoint customer không cần JWT.
- **Mobile có thêm auth của Agent-Native:** `server/plugins/auth.ts` khai báo plugin xác thực riêng. Chưa có bằng chứng luồng đặt món dùng cơ chế này làm danh tính khách hàng trong AuthModule của NestJS.
- **Cơ sở dữ liệu:** Admin không truy cập DB trực tiếp theo các đường gọi đã khảo sát. Nguồn dữ liệu nghiệp vụ chính của các luồng customer là backend NestJS. Tuy nhiên, Mobile có `drizzle/schema.ts` chứa các bảng `menu_items`, `orders`, `order_items`; `actions/list-orders.ts` đọc bảng `orders` từ DB riêng. Action đó không được route UI chính gọi; UI dùng API backend. Cần xác minh đây là dữ liệu mẫu/scaffold hay một chức năng còn dự định sử dụng.

### Realtime: các phía đang nhận gì?

| Sự kiện | Backend | Admin | Mobile |
|---|---|---|---|
| `order:new` | Phát khi tạo đơn | Đang lắng nghe | Không thấy đăng ký lắng nghe |
| `order:status-changed` | Phát khi đổi trạng thái | Đang lắng nghe | Đang lắng nghe theo tracking code |
| `table:status-changed` | Phát khi trạng thái bàn đổi | Bảng bàn có xử lý | Không thấy đăng ký lắng nghe |
| `menu:item-availability-changed` | Phát khi đổi còn/hết món | Hook menu có xử lý | Không thấy đăng ký lắng nghe |

Một chi tiết quan trọng: Backend **có phát realtime khi đổi tình trạng còn/hết món**, qua `item.service.ts`, nhưng điều đó không đồng nghĩa Mobile đang nhận sự kiện này. Ngoài ra, đường cập nhật giá món không phát sự kiện realtime trong đoạn service đã khảo sát. Vì vậy, không nên viết chung rằng “realtime đồng bộ toàn bộ menu giữa hai frontend”.

### Những điểm chưa đủ căn cứ để chốt

1. **Dữ liệu Drizzle của Mobile:** xác minh các bảng và action đọc DB riêng có phải dữ liệu mẫu/scaffold không, hay có chức năng thực tế cần giữ lại. Source hiện cho thấy action UI đặt món gọi backend, nhưng cũng có action khác đọc DB riêng.
2. **QR:** xác nhận QR cần mở URL chứa mã bàn hay chỉ hiển thị mã để khách tự chọn bàn. Source Mobile hiện chưa xác nhận luồng scan.
3. **Production:** cần domain, port và cấu hình triển khai đã lược bỏ secrets để dựng sơ đồ deployment thực tế. Repository có Docker cho Backend/Admin và cấu hình Netlify cho Mobile, nhưng chưa đủ chứng minh hệ thống production đang chạy đúng theo cấu hình nào.
4. **Dịch vụ ngoài:** Backend có cấu hình liên quan mail và VNPay; cần xác minh môi trường triển khai và các tích hợp thực tế trước khi đưa vào sơ đồ tổng thể.
5. **Đối chiếu API đầy đủ:** bảng trên là bản đồ các luồng chính, chưa phải kiểm kê mọi endpoint và mọi kiểu request/response.

**Tóm lại:** có thể mô tả hệ thống hiện tại là **một backend NestJS dạng modular monolith phục vụ hai frontend độc lập**, với REST làm kênh chính cho nghiệp vụ và Socket.IO bổ sung realtime. Riêng Web User Mobile có thêm lớp Agent-Native và một DB phụ; cần tách rõ DB/framework này khỏi PostgreSQL nghiệp vụ của backend khi viết sơ đồ và báo cáo.