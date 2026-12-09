# Bản đồ khảo sát kiến trúc backend

Đây là kết quả **phân tích source hiện có**, chưa phải nội dung chương báo cáo hoàn chỉnh và tôi không sửa code. Kết luận bên dưới dựa trên các file backend đã khảo sát; những điểm cần xác nhận thêm được tách riêng ở cuối.

## 1. Tổng quan kiến trúc

Backend có thể mô tả là **Modular Monolith (ứng dụng đơn khối có phân module)**: các module nghiệp vụ được chia riêng trong NestJS, nhưng cùng được nạp vào một `AppModule`, chạy trong cùng ứng dụng và truy cập chung PostgreSQL. Tôi chưa thấy cấu hình NestJS Microservices hay các dịch vụ backend độc lập trong source. Ứng dụng cung cấp HTTP API và Socket.IO Gateway. `app.module.ts:21` · `main.ts:14`

```mermaid
graph LR
    Client["Ứng dụng khách / quản trị"] -->|"HTTP REST /api"| Nest["NestJS backend<br/>một ứng dụng"]
    Client <-->|"Socket.IO namespace /orders"| Nest

    Nest -->|"TypeORM"| DB[("PostgreSQL")]
    Nest -->|"SMTP"| Mail["Mail provider"]
    Nest -->|"AWS SDK presigned PUT"| Storage["S3-compatible object storage"]
    Nest <-->|"Tạo URL / redirect trả kết quả"| VNPay["VNPay"]

    subgraph BackendApp["Cùng một ứng dụng NestJS"]
        Nest
        Auth["Auth / Users"]
        Catalog["Categories / Items"]
        Order["Tables / Orders / Payments"]
        Support["Realtime / Mail / Uploads / Reports"]
    end
```

**Cách đọc:** client gọi API hoặc kết nối Socket.IO đến cùng backend; backend dùng TypeORM với PostgreSQL, đồng thời kết nối các dịch vụ ngoài cho email, lưu trữ ảnh và thanh toán. Sơ đồ không khẳng định chi tiết hạ tầng của các nhà cung cấp ngoài: cấu hình thực tế lấy từ biến môi trường.

**Căn cứ:** khởi tạo ứng dụng và Socket.IO tại `main.ts`, khai báo PostgreSQL tại `app.module.ts:28`, cấu hình mail tại `mail.module.ts`, upload tại `uploads.service.ts` và VNPay tại `orders.module.ts`.

## 2. Công nghệ và thư viện được xác định

| Thành phần | Bằng chứng trong source |
|---|---|
| NestJS | `@nestjs/core` phiên bản khai báo `^11.0.1`; entry point tạo app bằng `NestFactory`. `package.json` · `main.ts` |
| TypeScript | Dependency khai báo `^5.7.3`; cấu hình `NodeNext`, target `ES2023`, decorator metadata. `package.json` · `tsconfig.json` |
| Package manager | Có `package-lock.json`; Docker cài bằng `npm ci`. `Dockerfile` |
| Database / ORM | PostgreSQL qua driver `pg` và TypeORM; entity khai báo bằng decorator. `app.module.ts` |
| Validation | `class-validator`, `class-transformer`, Nest `ValidationPipe` toàn cục. `main.ts:29` |
| Xác thực | Passport JWT, `passport-jwt`, `@nestjs/jwt`, `bcryptjs`. `jwt.strategy.ts` · `auth.service.ts` |
| Realtime | Socket.IO qua `@nestjs/websockets` và `@nestjs/platform-socket.io`. `realtime.gateway.ts` |
| Ảnh | AWS SDK S3 client và presigned URL; backend tạo URL PUT, client tải trực tiếp lên object storage. `uploads.service.ts` |
| Email | `@nestjs-modules/mailer`; gửi OTP qua SMTP. `mail.module.ts` · `mail.service.ts` |
| Thanh toán | `nestjs-vnpay` và `vnpay`. `orders.module.ts` |
| API docs | Swagger/OpenAPI, tài liệu được cấu hình tại `/api/docs`. `main.ts:42` |
| Triển khai | Dockerfile dùng Node 22 Alpine; compose khai báo container backend và PostgreSQL. `Dockerfile` · `docker-compose.yml` |

**Chưa thấy bằng chứng** về Redis, hàng đợi công việc, cache phân tán, message broker hoặc một microservice riêng.

## 3. Cấu trúc source và cách tổ chức

Các thành phần đáng chú ý:

- `src/main.ts`: bootstrap ứng dụng, cấu hình prefix, CORS, validation, exception filter và Swagger.
- `src/app.module.ts`: module gốc, cấu hình TypeORM và đăng ký guard toàn cục.
- `src/modules/<nghiệp vụ>/`: controller, service, DTO, entity, repository và module theo từng miền nghiệp vụ.
- `src/common/`: guard, decorator, filter, DTO dùng chung, enum, interface và repository cơ sở.
- `src/config/`: cấu hình môi trường và script seed database.

Cấu trúc theo module **không đồng nghĩa mỗi module là một dịch vụ độc lập**. Trong các module khảo sát, controller nhận request, service xử lý nghiệp vụ và repository dùng TypeORM để truy cập dữ liệu. Có repository interface và token DI cho một số miền như user, item, order, table, report. `base.repository.ts` · `constants.ts`

**Shared Module:** tôi chưa thấy một `CommonModule` riêng. Thay vào đó, `common/` là thư mục chứa mã dùng chung; `ConfigModule` được khai báo global, và `RealtimeModule` được đánh dấu `@Global()`. `app.module.ts` · `realtime.module.ts:10`

## 4. Bản đồ module và API

Prefix HTTP toàn cục là `/api`. Các API dưới đây được ghép từ prefix đó với `@Controller()` và route decorator trong source. `main.ts:20`

| Module | Trách nhiệm và API chính |
|---|---|
| **AuthModule** | Đăng nhập, refresh/logout, profile và đổi/đặt lại mật khẩu. Các route gồm `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/profile`, `PATCH /auth/profile`, `POST /auth/password/verify-password`, `/verify-otp`, `/forgot`. `auth.controller.ts` |
| **UsersModule** | Tạo, liệt kê, đọc, cập nhật, bật/tắt và xóa user: `POST/GET /users`, `GET/PATCH/DELETE /users/:id`, `PATCH /users/toggle-activate/:id`. `users.controller.ts` |
| **CategoriesModule** | CRUD danh mục; `GET /categories` public, các thao tác còn lại yêu cầu role `OWNER`. Service cũng tính số item theo category và kiểm tra điều kiện khi xóa. `categories.controller.ts` · `categories.service.ts` |
| **TableModule** | Quản lý bàn qua `/tables`, `/tables/:id`, `/tables/:id/toggle-status`; khách gia nhập qua `GET /tables/join/:miniUuid`, lấy bàn qua `GET /tables/:id`, và nhân viên tải QR PNG qua `GET /tables/:miniUuid/qr`. `miniUuid` là mã công khai riêng với UUID nội bộ; không còn endpoint liệt kê bàn công khai. `table.controller.ts` |
| **ItemsModule** | Quản lý món ở `/items`; khách xem menu qua `GET /customer/items` và `/customer/items/:id`. Có soft delete và cập nhật trạng thái còn món. `item-admin.controller.ts` · `item-customer.controller.ts` |
| **OrdersModule** | Khách tạo đơn và tra cứu bằng tracking code; nhân viên xem đơn, cập nhật trạng thái và xem đơn đang hoạt động theo bàn. Các route thanh toán nằm ở `PaymentsController` dưới `/payments`. `orders.controller.ts` · `payments.controller.ts` |
| **RealtimeModule** | Socket.IO namespace `/orders`; client có thể gửi `join-order-tracking` để vào room theo tracking code. `realtime.gateway.ts` |
| **ReportsModule** | Báo cáo doanh thu, món bán chạy và xu hướng theo ngày/tuần. Các route bắt đầu bằng `/reports`; controller yêu cầu role `OWNER`. `reports.controller.ts` |
| **UploadsModule** | `POST /uploads/presigned-url` tạo URL PUT tạm thời cho ảnh. Controller yêu cầu role `OWNER`; định dạng được giới hạn JPEG, PNG, WebP. `uploads.controller.ts` · `uploads.service.ts` |
| **MailModule** | Không có REST controller trong module; cung cấp `MailService` cho luồng gửi OTP. `mail.module.ts` |

### Quan hệ giữa các module

```mermaid
graph TD
    App["AppModule"] --> Auth["AuthModule"]
    App --> Users["UsersModule"]
    App --> Categories["CategoriesModule"]
    App --> Tables["TableModule"]
    App --> Uploads["UploadsModule"]
    App --> Items["ItemsModule"]
    App --> Realtime["RealtimeModule"]
    App --> Orders["OrdersModule"]
    App --> Mail["MailModule"]
    App --> Reports["ReportsModule"]

    Auth <-->|"forwardRef / service token"| Users
    Categories <-->|"forwardRef / repository và service"| Items
    Tables <-->|"forwardRef / kiểm tra đơn đang hoạt động"| Orders

    Auth --> Mail
    Orders --> Items
    Items -.->|"REALTIME_SERVICE_TOKEN"| Realtime
    Tables -.->|"REALTIME_SERVICE_TOKEN"| Realtime
    Orders -.->|"REALTIME_SERVICE_TOKEN"| Realtime

    Reports -->|"TypeORM forFeature(Order, OrderItem, Item)"| DB[("PostgreSQL")]
    Auth --> DB
    Users --> DB
    Categories --> DB
    Items --> DB
    Tables --> DB
    Orders --> DB
```

**Cách đọc:** `AppModule` nạp các module trong cùng ứng dụng. Các cặp có `forwardRef` là phụ thuộc vòng ở mức module/service; `RealtimeModule` cung cấp token toàn cục, nên một số module dùng service realtime mà không khai báo import trực tiếp. `ReportsModule` đăng ký entity bằng TypeORM và truy vấn dữ liệu báo cáo, thay vì gọi `OrdersService`.

**Căn cứ:** khai báo module và `forwardRef` tại `auth.module.ts`, `users.module.ts`, `categories.module.ts`, `item.module.ts`, `table.module.ts`, `orders.module.ts` và `reports.module.ts`.

### Mẫu xử lý request

```mermaid
flowchart LR
    Client["Client"] --> Guards["Global guards<br/>JWT rồi đến roles"]
    Guards --> Controller["Controller<br/>route, DTO, HTTP"]
    Controller --> Service["Service<br/>nghiệp vụ"]
    Service --> Repository["Repository / TypeORM Repository"]
    Repository --> DB[("PostgreSQL")]

    Service -.->|"gọi service module khác"| OtherService["Service module khác"]
    Service -.->|"phát sự kiện"| Socket["RealtimeService / Socket.IO"]
```

**Cách đọc:** guard kiểm tra request trước khi vào controller; controller nhận dữ liệu và gọi service; service thực hiện nghiệp vụ rồi dùng repository/TypeORM để đọc ghi DB. Đây là mô hình phổ biến, nhưng không phải mọi đường truy cập đều qua một repository nghiệp vụ: `ReportsModule` có repository riêng để aggregate dữ liệu.

## 5. Thiết kế dữ liệu

Tám entity ánh xạ thành các bảng dưới đây. Những tên cột có `name` trong decorator được ghi theo tên DB đã ánh xạ; các cột không chỉ định `name` giữ tên thuộc tính entity theo cấu hình naming mặc định. `app.module.ts:38`

| Bảng | Cột chính và ràng buộc nổi bật |
|---|---|
| `users` | `id` PK; `email` unique; `password_hash`; `role`; `full_name`; `phone` nullable, unique; `is_active`; `createdAt`; `updatedAt`. `user.entity.ts` |
| `refresh_tokens` | `id` PK; `user_id` FK, unique; `token_hash`; `expired_at`; `revoked_at` nullable. Xóa user cascade xóa token. `refresh-token.entity.ts` |
| `reset_password_tokens` | `id` PK; `email` unique; `otp` unique; `expired_at`; `created_at`. Entity không khai báo FK sang `users`. `reset-password-token.entity.ts` |
| `categories` | `id` PK; `name` unique; `description` nullable; `createdAt`; `updatedAt`. `totalItem` là thuộc tính tính toán, không có `@Column`. `category.entity.ts` |
| `items` | `id` PK; `name`; `price`; `images_url` nullable; `description` nullable; `is_remain`; `category_id` nullable FK; `created_at`; `updated_at`; `deleted_at`. Xóa category đặt `category_id` thành NULL. `item.entity.ts` |
| `tables` | `id` UUID PK; `name` unique; `capacity`; `status`; `created_at`; `updated_at`. `table.entity.ts` |
| `orders` | `id` PK; `table_id` FK; `tracking_code` unique; `status`; `total_amount`; `payment_method` nullable; `cancel_reason` nullable; `created_at`; `updated_at`; `paid_at` nullable. `order.entity.ts` |
| `order_items` | PK ghép `(order_id, item_id)`; cả hai là FK; `quantity`; `price_at_order`; `note` nullable. Xóa order cascade; item được tham chiếu thì bị chặn xóa. `order-item.entity.ts` |

```mermaid
erDiagram
    users {
        int id PK
        varchar(100) email UK
        varchar(255) password_hash
        enum role
        varchar(100) full_name
        varchar(20) phone UK
        boolean is_active
        timestamp createdAt
        timestamp updatedAt
    }

    refresh_tokens {
        varchar(36) id PK
        int user_id FK,UK
        varchar(512) token_hash
        timestamp expired_at
        timestamp revoked_at
    }

    reset_password_tokens {
        int id PK
        varchar email UK
        varchar(6) otp UK
        timestamp expired_at
        timestamp created_at
    }

    categories {
        int id PK
        varchar(100) name UK
        varchar(255) description
        timestamp createdAt
        timestamp updatedAt
    }

    items {
        int id PK
        varchar(150) name
        decimal(10,2) price
        json images_url
        varchar(500) description
        boolean is_remain
        int category_id FK
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    tables {
        uuid id PK
        varchar(100) name UK
        int capacity
        enum status
        timestamp created_at
        timestamp updated_at
    }

    orders {
        int id PK
        uuid table_id FK
        varchar(11) tracking_code UK
        enum status
        decimal(10,2) total_amount
        enum payment_method
        varchar(255) cancel_reason
        timestamp created_at
        timestamp updated_at
        timestamp paid_at
    }

    order_items {
        int order_id PK,FK
        int item_id PK,FK
        int quantity
        decimal(10,2) price_at_order
        varchar(255) note
    }

    users ||--o| refresh_tokens : "co toi da mot refresh token"
    categories o|--o{ items : "phan loai"
    tables ||--o{ orders : "co don"
    orders ||--o{ order_items : "gom dong don"
    items ||--o{ order_items : "duoc dat"
```

**Cách đọc:** `PK` là khóa chính, `FK` là khóa ngoại, `UK` là unique. Một item có thể không thuộc category; mỗi order phải thuộc một table; `order_items` là bảng nối order với item và lưu snapshot giá tại thời điểm đặt. `refresh_tokens.user_id` khai báo quan hệ `ManyToOne` nhưng đồng thời unique, nên tối đa một dòng token cho mỗi user.

## 6. Luồng nghiệp vụ trọng tâm

### Tạo đơn và cập nhật realtime

```mermaid
sequenceDiagram
    actor Customer as Khách hàng
    participant API as OrdersController
    participant Service as OrdersService
    participant Tables as TableService
    participant Items as ItemsService
    participant DB as PostgreSQL
    participant RT as RealtimeService
    actor Staff as Client nhân viên
    actor Tracker as Client theo dõi đơn

    Customer->>API: POST /api/orders
    API->>Service: createOrder(dto)
    Service->>Tables: Kiểm tra table UUID / trạng thái
    Service->>Items: Lấy item theo ID
    Service->>Service: Kiểm tra tồn tại, còn món<br/>tính tổng và chụp giá
    Service->>DB: Transaction: lưu order + order_items<br/>và cập nhật table OCCUPIED
    DB-->>Service: Order đã lưu
    Service->>RT: Phát order:new
    RT-->>Staff: Broadcast sự kiện đơn mới
    Service-->>Customer: Trả order và trackingCode

    Tracker->>RT: join-order-tracking(trackingCode)
    RT-->>Tracker: Tham gia room order:track:<code>

    Staff->>API: PATCH /api/orders/:id/status
    API->>Service: updateStatus(id, dto)
    Service->>Service: Kiểm tra state transition
    Service->>DB: Lưu trạng thái / giải phóng bàn nếu hết đơn active
    Service->>RT: order:status-changed
    RT-->>Tracker: Gửi vào tracking room
    RT-->>Staff: Broadcast sự kiện trạng thái
```

**Cách đọc:** đơn chỉ được lưu sau khi kiểm tra bàn và item; việc lưu đơn, các dòng món và chuyển bàn sang `OCCUPIED` nằm trong transaction. Khi nhân viên cập nhật trạng thái, service kiểm tra state machine, cập nhật DB rồi phát sự kiện cho client. Các căn cứ chính là `orders.service.ts:53`, `orders.service.ts:116`, `orders.service.ts:199` và `realtime.gateway.ts:46`.

State machine hiện khai báo trong service: `NEW → PREPARING → SERVED → PAID`; `CANCEL` có thể là trạng thái kế tiếp từ `NEW`, `PREPARING` hoặc `SERVED`. `PAID` và `CANCEL` là trạng thái cuối. Checkout theo bàn/đơn có luồng riêng để đánh dấu thanh toán và giải phóng bàn khi không còn đơn active. `orders.service.ts:23` · `orders.service.ts:502`

### Đăng nhập và xác thực

1. `POST /api/auth/login` nhận email/password; service tìm user và so sánh mật khẩu bằng bcrypt.
2. Backend tạo access JWT và refresh JWT. Refresh token được hash và lưu DB; giá trị token gốc được trả qua cookie `httpOnly`, còn access token nằm trong response.
3. Guard toàn cục dùng JWT strategy lấy bearer token từ `Authorization`; strategy tra user, kiểm tra active rồi gắn user đã loại password hash vào request.
4. `/auth/refresh` đọc refresh token từ cookie, xác minh JWT, trạng thái, hạn dùng và hash trong DB rồi cấp cặp token mới; logout đánh dấu refresh token đã revoke.

Nguồn: `auth.controller.ts`, `auth.service.ts`, `jwt.strategy.ts`, `jwt-auth.guard.ts`.

### Các luồng nghiệp vụ còn lại

- **Tài khoản:** `UsersService` hash password khi tạo/cập nhật; chuyển role hoặc deactivate user có thể revoke refresh token. `users.service.ts`
- **Bàn/QR:** mỗi bàn có `miniUuid` duy nhất; backend sinh PNG QR từ URL join và trả redirect tới Web User Mobile sau khi xác thực bàn. Mã không hợp lệ hoặc bàn `CLOSED` không được gia nhập. `PUBLIC_API_BASE_URL` và `CUSTOMER_APP_URL` phải được cấu hình theo môi trường. `table.controller.ts` · `table.service.ts`
- **Danh mục/món:** category có kiểm tra trùng tên; xóa category bị chặn nếu còn item chưa xóa mềm. Item lưu `priceAtOrder` riêng trong dòng order để giữ giá lịch sử. `categories.service.ts` · `order-item.entity.ts`
- **Báo cáo:** truy vấn chỉ tính các order có trạng thái `PAID`; repository dùng aggregate SQL, group by item/ngày/tuần. `report.repository.ts`
- **Upload:** backend tạo presigned URL hết hạn sau 300 giây; client có thể upload trực tiếp lên storage. `uploads.service.ts`
- **Email:** OTP đặt lại mật khẩu được lưu với hạn 5 phút rồi gửi qua MailService. `auth.service.ts` · `mail.service.ts`
- **VNPay:** có tạo URL thanh toán và route browser return; chưa thấy controller endpoint riêng cho IPN server-to-server trong danh sách route. `payments.controller.ts`

## 7. Các cơ chế kỹ thuật

- **Global guards:** `JwtAuthGuard` chạy trước `RolesGuard`; `@Public()` bỏ qua kiểm tra JWT, `@Roles()` cung cấp metadata role. Route không có metadata role được cho qua nếu đã xác thực. `app.module.ts:58` · `roles.guard.ts`
- **Validation:** `ValidationPipe` bật `whitelist`, `forbidNonWhitelisted` và `transform`; DTO dùng decorator của `class-validator`/`class-transformer`. Một số route còn dùng `ParseIntPipe` hoặc `ParseUUIDPipe`. `main.ts:29`
- **Exception:** filter đang đăng ký tạo response lỗi thống nhất, log lỗi bằng Nest `Logger`, và chỉ trả stack trace khi `NODE_ENV=development`. `http-exception.filter.ts`
- **Realtime:** Gateway có namespace `/orders`; service phát broadcast toàn namespace hoặc gửi theo room. `realtime.gateway.ts` · `realtime.service.ts`
- **CORS/cookie:** CORS bật credentials và lấy origin từ cấu hình; `cookie-parser` dùng để đọc refresh cookie. `main.ts` · `cors.util.ts`
- **Timezone:** entry point đặt process timezone UTC trước khi dùng DB/date. `set-timezone.ts`
- **Seed:** script seed tạo tài khoản OWNER và các bàn mặc định nếu DB chưa có dữ liệu. Docker runner gọi seed trước khi chạy app. `seed.ts` · `Dockerfile`

## 8. Đánh giá ban đầu và điểm cần kiểm tra

### Điểm hợp lý đã thấy

- Có ranh giới nghiệp vụ bằng NestJS module.
- Controller và service tách trách nhiệm; nhiều miền có repository abstraction và token DI.
- Luồng order dùng transaction cho các cập nhật liên quan đơn/bàn.
- Có state machine cho trạng thái order.
- Dòng order giữ snapshot giá; item dùng soft delete để giữ liên kết lịch sử.
- Có DTO validation và response/error envelope dùng chung.

### Rủi ro hoặc điểm chưa rõ từ source

Các điểm dưới đây là **nhận xét từ code**, không phải kết quả kiểm thử runtime:

1. **Schema production:** TypeORM bật `synchronize: true`; trong `backend/src` chưa thấy migration. Cần xác nhận cách quản lý schema khi triển khai thật. `app.module.ts:39`
2. **Phân quyền quản lý user:** `UsersController` yêu cầu JWT nhưng decorator `@Roles(Role.OWNER)` ở cấp controller đang bị comment. Theo logic của `RolesGuard`, nếu không có metadata role thì user đã đăng nhập được qua guard này. Cần xác nhận đây có phải chủ ý. `users.controller.ts:28` · `roles.guard.ts`
3. **Xác minh VNPay:** trong `handleVnpayIpn`, lời gọi kiểm tra chữ ký IPN đang bị comment. `handleVnpayReturn` gọi logic IPN trước khi gọi `verifyReturnUrl`, trong khi logic IPN có thể cập nhật order. Đây là luồng cần rà soát trước khi coi kết quả browser return là bằng chứng thanh toán. `orders.service.ts:406` · `orders.service.ts:459`
4. **Realtime tracking:** handler cho phép client gửi tracking code để vào room; trong handler chưa thấy bước xác thực user hoặc kiểm tra order tồn tại. Cần làm rõ tracking code có được xem là bí mật đủ để cấp quyền theo dõi hay không. `realtime.gateway.ts:46`
5. **Role của thao tác đổi trạng thái bàn:** `toggle-status` có hai decorator `@Roles` liên tiếp—một cho `STAFF, OWNER`, một cho `OWNER`. Cần kiểm tra hành vi metadata cuối cùng và role mong muốn. `table.controller.ts:78`
6. **Ràng buộc dữ liệu user:** entity giới hạn `full_name` 100 ký tự nhưng DTO tạo/cập nhật user cho phép 255 ký tự. DTO tạo user cũng chưa thể hiện giới hạn số ký tự cho phone, trong khi cột DB giới hạn 20. `user.entity.ts` · `user-dtos.ts`
7. **Menu khách:** controller khách và admin dùng chung service/repository query; query item hiện không lọc `isRemain`. Cần xác nhận khách có chủ ý nhìn thấy món hết hàng hay không. `item-customer.controller.ts` · `item.repo.ts:21`
8. **Enum thanh toán:** `enums.ts` khai báo `PaymentMethod` hai lần; đồng thời `PaymentStatus` được khai báo nhưng chưa thấy entity dùng. Cần xác nhận khả năng build và enum giá trị dự định. `enums.ts:14` · `enums.ts:25`
9. **Seed credentials:** script seed có ghi `SEED_ADMIN_PASSWORD` ra stdout khi tạo owner. Cần bảo đảm log production không lưu/hiển thị giá trị nhạy cảm. `seed.ts`
10. **Quan hệ vòng module:** Auth–Users, Categories–Items, Tables–Orders dùng `forwardRef`; có thể làm tăng độ gắn kết và cần giải thích rõ trong sơ đồ kiến trúc.

## 9. Điều đã xác định và điều cần xác nhận thêm

**Đã xác định từ source:** PostgreSQL + TypeORM; 8 entity; ứng dụng NestJS đơn khối phân module; REST API có global prefix `/api`; global JWT/role guards; Socket.IO gateway; luồng order, báo cáo, upload, email và VNPay được triển khai ở mức code như mô tả trên.

**Cần kiểm tra thêm trước khi chốt báo cáo:**

- Cấu hình thật của `.env` và DB đang chạy; không đọc hoặc đưa secret vào báo cáo.
- Schema trên PostgreSQL có khớp entity hiện tại không.
- Môi trường production có dùng migration ngoài thư mục `backend/src` không.
- Frontend kết nối Socket.IO namespace/event nào và có xác thực socket hay không.
- Cấu hình/luồng callback thực tế VNPay, nhất là xác minh chữ ký trước khi đổi trạng thái đơn.
- Hành vi role mong muốn cho các route quản trị user và toggle bàn.
- Kết quả build/test hiện tại; source có một số điểm cần kiểm chứng như khai báo enum `PaymentMethod` lặp.

## 10. Khái niệm NestJS nên nắm và thứ tự tìm hiểu

1. **Module, provider, dependency injection** — `@Module`, `providers`, `exports`, token và `forwardRef`.
2. **Request lifecycle** — guard → pipe/validation → controller → service → repository → database.
3. **DTO và validation** — `class-validator`, `class-transformer`, `ValidationPipe`.
4. **Entity, repository, transaction** — ánh xạ TypeORM và khóa ngoại.
5. **Authentication/authorization** — JWT strategy, global guard, metadata `@Public()`/`@Roles()`.
6. **Gateway và Socket.IO room** — sự khác nhau giữa broadcast và phát theo room.
7. **Exception filter và cấu hình ứng dụng** — response lỗi, biến môi trường, bootstrap.
8. **Tích hợp hệ thống ngoài** — SMTP, presigned URL và VNPay.

Với báo cáo khóa luận sau này, có thể sắp xếp thành: **tổng quan kiến trúc → công nghệ → module và quan hệ phụ thuộc → dữ liệu/ERD → các luồng nghiệp vụ → cơ chế kỹ thuật → đánh giá và giới hạn**. Trước khi viết thành văn bản hoàn chỉnh, nên xác nhận các điểm trong mục 9, đặc biệt là luồng VNPay và phân quyền user.