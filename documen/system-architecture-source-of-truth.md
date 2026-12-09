# TÀI LIỆU KIẾN TRÚC TỔNG THỂ HỆ THỐNG

## System Architecture Source of Truth

-   **Mục đích:** Là tài liệu nền thống nhất ngữ cảnh cho AI, lập trình
    viên và người viết báo cáo khóa luận.
-   **Phạm vi:** Backend NestJS, Web Admin và Web User Mobile.
-   **Phiên bản tài liệu:** 1.0 -- bản tổng hợp từ ba tài liệu khảo sát
    source code và thông tin triển khai do chủ dự án cung cấp.
-   **Nguyên tắc:** Tài liệu mô tả hiện trạng có bằng chứng; không biến
    định hướng tương lai thành chức năng đã hoàn thành.

------------------------------------------------------------------------

# 1. Hướng dẫn sử dụng tài liệu này cho AI

Đây là tài liệu tham chiếu chính (source of truth) về kiến trúc tổng thể
của dự án. Khi phân tích hoặc đề xuất bất kỳ thay đổi nào, AI cần tuân
thủ các quy tắc sau:

1.  Đọc tài liệu này trước khi đưa ra kết luận về kiến trúc, công nghệ,
    luồng nghiệp vụ hoặc phạm vi chức năng.
2.  Phân biệt rõ:
    -   **ĐÃ XÁC NHẬN -- SOURCE:** Có bằng chứng trong source code được
        khảo sát.
    -   **ĐÃ XÁC NHẬN -- OWNER:** Thông tin do chủ dự án trực tiếp cung
        cấp, nhưng không nhất thiết đã được kiểm chứng trong source.
    -   **ĐỊNH HƯỚNG:** Mong muốn hoặc phương án dự kiến, chưa được coi
        là chức năng đã triển khai.
    -   **CHƯA XÁC MINH:** Cần kiểm tra thêm trước khi kết luận.
3.  Không tự ý đổi công nghệ, framework, kiến trúc, tên module, tên
    entity, API, role hoặc trạng thái nghiệp vụ.
4.  Không mô tả một chức năng là "đã hoàn thành" nếu tài liệu đánh dấu
    là định hướng hoặc chưa xác minh.
5.  Khi đề xuất sửa đổi, phải nêu rõ đó là:
    -   sửa lỗi hiện tại;
    -   hoàn thiện chức năng còn thiếu;
    -   thay đổi thiết kế;
    -   hay mở rộng phạm vi.
6.  Nếu source code mới mâu thuẫn với tài liệu này, ưu tiên kiểm tra
    source code mới nhất và cập nhật tài liệu sau khi có bằng chứng.
    Không âm thầm hợp nhất hai phiên bản mâu thuẫn.
7.  Không tự bịa endpoint, bảng dữ liệu, thuộc tính, event, quan hệ hoặc
    cấu hình môi trường.
8.  Không đưa mật khẩu, access token, refresh token, signing secret, API
    key, thông tin kết nối database hoặc giá trị `.env` vào tài liệu/báo
    cáo.
9.  Khi viết báo cáo khóa luận, phải mô tả đúng hiện trạng triển khai.
    Có thể trình bày định hướng phát triển ở phần riêng, không được nhập
    nhằng với kết quả đã thực hiện.
10. Nếu thiếu thông tin có ảnh hưởng lớn đến quyết định kỹ thuật, hãy
    hỏi người dùng một câu làm rõ thay vì tự giả định.

## 1.1. Quy ước trạng thái thông tin

  -----------------------------------------------------------------------
  Nhãn                    Ý nghĩa                 Cách AI được phép sử
                                                  dụng
  ----------------------- ----------------------- -----------------------
  `[SOURCE-CONFIRMED]`    Đã thấy trong source    Có thể mô tả là hiện
                          khảo sát                trạng trong source

  `[OWNER-CONFIRMED]`     Chủ dự án trực tiếp xác Có thể dùng làm bối
                          nhận                    cảnh triển khai, nhưng
                                                  không gán thành bằng
                                                  chứng source

  `[PLANNED]`             Định hướng hoặc kế      Chỉ mô tả là dự
                          hoạch                   kiến/chưa hoàn thành

  `[TO-VERIFY]`           Chưa đủ bằng chứng hoặc Không tự chốt; cần kiểm
                          có mâu thuẫn            tra

  `[RISK]`                Phát hiện có thể gây    Phải mô tả là nhận xét
                          lỗi hoặc rủi ro         từ source, chưa đồng
                                                  nghĩa đã tái hiện
                                                  runtime
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 2. Tổng quan dự án

## 2.1. Mục tiêu nghiệp vụ

Dự án hướng tới xây dựng **hệ thống quản lý đặt món và vận hành nhà hàng
F&B bằng QR**. Hệ thống hỗ trợ các hoạt động chính trong một nhà hàng
phục vụ tại bàn:

-   Quản lý tài khoản chủ nhà hàng và nhân viên.
-   Quản lý bàn ăn.
-   Quản lý danh mục và món ăn.
-   Cho khách xem thực đơn và gửi yêu cầu đặt món.
-   Tiếp nhận, xử lý và cập nhật trạng thái đơn hàng cho nhân viên.
-   Theo dõi trạng thái đơn hàng theo thời gian thực.
-   Hỗ trợ quy trình thu ngân và thanh toán.
-   Tổng hợp báo cáo doanh thu và món bán chạy.

**Lưu ý phạm vi:** Đây là hệ thống tập trung vào quy trình vận hành nhà
hàng phục vụ tại bàn. Không tự mở rộng thành hệ thống giao hàng, sàn
thương mại điện tử, quản lý nhiều chi nhánh hoặc ứng dụng native mobile
nếu chưa có yêu cầu và bằng chứng riêng.

## 2.2. Các ứng dụng trong hệ thống

Hệ thống hiện có ba phần mã nguồn chính:

  -----------------------------------------------------------------------
  Thành phần              Vai trò                 Công nghệ chính
  ----------------------- ----------------------- -----------------------
  Backend                 API nghiệp vụ, xác      NestJS, TypeScript,
                          thực, dữ liệu, realtime TypeORM, PostgreSQL,
                          và tích hợp dịch vụ     Socket.IO
                          ngoài                   

  Web Admin               Giao diện quản trị và   Next.js, React,
                          vận hành cho            TypeScript
                          OWNER/STAFF             

  Web User Mobile         Giao diện web           React, React Router
                          mobile-first cho khách  SSR, Vite, TypeScript
                          đặt món                 
  -----------------------------------------------------------------------

Ba phần này là ba ứng dụng/thành phần phần mềm riêng, nhưng **không có
nghĩa backend đang triển khai theo microservices**. Backend hiện được
phân tích là một ứng dụng NestJS dạng Modular Monolith.

------------------------------------------------------------------------

# 3. Kiến trúc tổng thể hiện tại

## 3.1. Sơ đồ hệ thống

``` mermaid
flowchart TB
    subgraph Clients["Các ứng dụng phía người dùng"]
        Admin["Web Admin<br/>Next.js + React"]
        Customer["Web User Mobile<br/>React + React Router SSR"]
    end

    subgraph Backend["Backend Application – Modular Monolith"]
        API["NestJS REST API<br/>Global prefix: /api"]
        RT["Socket.IO Gateway<br/>Namespace: /orders"]
        Modules["Các module nghiệp vụ<br/>Auth, Users, Categories, Tables,<br/>Items, Orders, Reports, Uploads, Mail, Realtime"]
        API --> Modules
        RT --> Modules
    end

    DB[("PostgreSQL<br/>TypeORM")]
    S3["S3-compatible Object Storage"]
    SMTP["SMTP / Mail Provider"]
    Payment["Payment Gateway<br/>VNPay code hiện có"]

    Admin -->|"HTTPS/REST"| API
    Customer -->|"HTTPS/REST qua customer actions"| API
    Admin <-->|"Socket.IO"| RT
    Customer <-->|"Socket.IO"| RT

    Modules --> DB
    Modules -->|"Presigned URL flow"| S3
    Modules --> SMTP
    Modules --> Payment
```

### Cách hiểu sơ đồ

-   Web Admin và Web User Mobile là hai frontend có mục đích sử dụng
    khác nhau.
-   Cả hai frontend gọi chung backend NestJS.
-   Backend cung cấp REST API với prefix `/api`.
-   Backend cung cấp Socket.IO namespace `/orders` cho cập nhật
    realtime.
-   PostgreSQL là cơ sở dữ liệu nghiệp vụ được backend truy cập qua
    TypeORM.
-   Backend tích hợp dịch vụ email, object storage và cổng thanh toán.
-   Sơ đồ mô tả các tích hợp được tìm thấy trong source; không khẳng
    định các dịch vụ ngoài đã được cấu hình production hoặc vận hành ổn
    định.

## 3.2. Kiểu kiến trúc backend

`[SOURCE-CONFIRMED]` Backend hiện là **Modular Monolith**:

-   Một ứng dụng NestJS được khởi tạo từ `AppModule`.
-   Các module nghiệp vụ được tách theo chức năng.
-   Các module chạy trong cùng ứng dụng.
-   Các module sử dụng chung PostgreSQL.
-   Có quan hệ phụ thuộc giữa một số module, trong đó có `forwardRef`.
-   REST API và Socket.IO Gateway cùng nằm trong backend này.

Không mô tả backend là Microservices. Trong source khảo sát chưa thấy
các backend service độc lập, message broker hoặc cấu hình NestJS
Microservices.

## 3.3. Ranh giới trách nhiệm

  -----------------------------------------------------------------------
  Thành phần              Chịu trách nhiệm        Không nên đặt trách
                                                  nhiệm chính ở đây
  ----------------------- ----------------------- -----------------------
  Web Admin               Hiển thị dữ liệu quản   Quyết định cuối cùng về
                          trị, form, bảng,        quyền truy cập hoặc
                          dashboard, giao diện    tính hợp lệ nghiệp vụ
                          bếp/thu ngân            

  Web User Mobile         Hiển thị menu, giỏ      Tự quyết định giá cuối
                          hàng, gửi yêu cầu đặt   cùng, trạng thái đơn
                          món, theo dõi đơn       hợp lệ hoặc trạng thái
                                                  thanh toán

  Backend                 Xác thực, phân quyền,   Phụ thuộc vào state
                          kiểm tra dữ liệu, xử lý giao diện frontend để
                          nghiệp vụ, lưu dữ liệu, đảm bảo tính đúng đắn
                          phát realtime           

  PostgreSQL              Lưu trữ dữ liệu nghiệp  Không phải nơi frontend
                          vụ có cấu trúc          truy cập trực tiếp
                                                  trong luồng chính

  Object Storage          Lưu trữ ảnh được upload Không thay thế database
                                                  nghiệp vụ

  SMTP                    Gửi email/OTP           Không xử lý nghiệp vụ
                                                  đơn hàng

  Payment Gateway         Xử lý giao dịch thanh   Không được coi là đã
                          toán qua nhà cung cấp   thanh toán chỉ dựa vào
                                                  chuyển hướng trình
                                                  duyệt
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 4. Backend -- NestJS

## 4.1. Công nghệ

  -----------------------------------------------------------------------
  Nhóm                    Công nghệ / thành phần  Vai trò
  ----------------------- ----------------------- -----------------------
  Framework               NestJS 11               Xây dựng backend

  Ngôn ngữ                TypeScript              Ngôn ngữ chính

  Database                PostgreSQL              Lưu dữ liệu nghiệp vụ

  ORM                     TypeORM                 Mapping entity và truy
                                                  vấn DB

  Validation              class-validator,        Kiểm tra dữ liệu đầu
                          class-transformer,      vào
                          ValidationPipe          

  Authentication          Passport JWT,           Đăng nhập và xác thực
                          `@nestjs/jwt`, bcryptjs 

  Realtime                Socket.IO / Nest        Cập nhật trạng thái
                          WebSockets              theo thời gian thực

  Upload                  AWS SDK S3, presigned   Cấp URL upload ảnh
                          URL                     

  Email                   Nest mailer, SMTP       Gửi OTP

  API documentation       Swagger/OpenAPI         Tài liệu API tại
                                                  `/api/docs`

  Container config        Dockerfile,             Cấu hình đóng gói/chạy
                          docker-compose          container trong source
  -----------------------------------------------------------------------

Không có bằng chứng trong source khảo sát về Redis, message broker,
distributed cache hoặc backend microservice độc lập.

## 4.2. Danh sách module

  -----------------------------------------------------------------------
  Module                              Trách nhiệm chính
  ----------------------------------- -----------------------------------
  `AuthModule`                        Đăng nhập, refresh/logout, profile,
                                      đổi/đặt lại mật khẩu

  `UsersModule`                       Quản lý tài khoản người dùng

  `CategoriesModule`                  Quản lý danh mục món ăn

  `TableModule`                       Quản lý bàn, truy vấn bàn cho khách

  `UploadsModule`                     Tạo presigned URL để upload ảnh

  `ItemsModule`                       Quản lý món ăn và menu công khai

  `RealtimeModule`                    Socket.IO Gateway và phát sự kiện
                                      realtime

  `OrdersModule`                      Tạo đơn, quản lý trạng thái, thanh
                                      toán

  `MailModule`                        Cung cấp dịch vụ gửi email/OTP

  `ReportsModule`                     Báo cáo doanh thu, món bán chạy, xu
                                      hướng
  -----------------------------------------------------------------------

Các module trên cùng thuộc một ứng dụng NestJS. Không tự chuyển chúng
thành các service độc lập trong sơ đồ hoặc báo cáo.

## 4.3. Request lifecycle tổng quát

``` mermaid
flowchart LR
    Client["HTTP Client"] --> Jwt["JwtAuthGuard"]
    Jwt --> Role["RolesGuard"]
    Role --> Validation["Validation Pipe / DTO"]
    Validation --> Controller["Controller"]
    Controller --> Service["Service"]
    Service --> Repository["Repository / TypeORM"]
    Repository --> DB[("PostgreSQL")]
    Service --> Other["Service/module nghiệp vụ khác"]
    Service --> RT["RealtimeService"]
```

Thứ tự và cách áp dụng guard/validation cần được kiểm tra theo cấu hình
route cụ thể. Sơ đồ trên biểu diễn đường xử lý tổng quát đã khảo sát,
không thay thế việc đọc code từng endpoint.

## 4.4. Mô hình dữ liệu hiện có

`[SOURCE-CONFIRMED]` Tài liệu khảo sát ghi nhận 8 entity chính:

1.  `User`
2.  `RefreshToken`
3.  `ResetPasswordToken`
4.  `Category`
5.  `Item`
6.  `Table`
7.  `Order`
8.  `OrderItem`

### Quan hệ dữ liệu khái quát

``` mermaid
erDiagram
    users ||--o| refresh_tokens : owns
    categories o|--o{ items : classifies
    tables ||--o{ orders : has
    orders ||--o{ order_items : contains
    items ||--o{ order_items : referenced_by

    users {
        int id PK
        string email UK
        string password_hash
        enum role
        string full_name
        string phone
        boolean is_active
    }

    refresh_tokens {
        string id PK
        int user_id FK,UK
        string token_hash
        timestamp expired_at
        timestamp revoked_at
    }

    reset_password_tokens {
        int id PK
        string email UK
        string otp UK
        timestamp expired_at
    }

    categories {
        int id PK
        string name UK
        string description
    }

    items {
        int id PK
        string name
        decimal price
        json images_url
        boolean is_remain
        int category_id FK
        timestamp deleted_at
    }

    tables {
        uuid id PK
        string name UK
        int capacity
        enum status
    }

    orders {
        int id PK
        uuid table_id FK
        string tracking_code UK
        enum status
        decimal total_amount
        enum payment_method
        timestamp paid_at
    }

    order_items {
        int order_id PK,FK
        int item_id PK,FK
        int quantity
        decimal price_at_order
        string note
    }
```

### Ý nghĩa nghiệp vụ quan trọng

-   Một bàn có thể có nhiều đơn hàng.
-   Một đơn hàng thuộc về một bàn.
-   Một đơn hàng có nhiều dòng món thông qua `OrderItem`.
-   `OrderItem.price_at_order` lưu giá tại thời điểm đặt, không nên thay
    bằng giá menu hiện tại khi hiển thị lịch sử.
-   Một món có thể thuộc một danh mục; `category_id` có thể nullable.
-   Bàn sử dụng UUID làm khóa chính.
-   `tracking_code` được dùng trong luồng tra cứu/theo dõi đơn.

Đây là mô hình entity được ghi nhận trong source khảo sát, không phải
xác nhận rằng schema database production đã đồng bộ hoàn toàn với
entity.

## 4.5. Trạng thái đơn hàng

`[SOURCE-CONFIRMED]` State machine được tìm thấy trong backend:

``` mermaid
stateDiagram-v2
    [*] --> NEW
    NEW --> PREPARING
    PREPARING --> SERVED
    SERVED --> PAID

    NEW --> CANCEL
    PREPARING --> CANCEL
    SERVED --> CANCEL

    PAID --> [*]
    CANCEL --> [*]
```

-   Trạng thái chính: `NEW`, `PREPARING`, `SERVED`, `PAID`.
-   Có thể chuyển sang `CANCEL` từ `NEW`, `PREPARING`, `SERVED`.
-   `PAID` và `CANCEL` là trạng thái kết thúc theo logic đã khảo sát.
-   Backend kiểm tra chuyển trạng thái trong service.
-   Checkout theo bàn/đơn có logic cập nhật thanh toán và giải phóng bàn
    khi không còn đơn active.

Không tự thêm trạng thái như `PENDING_PAYMENT`, `CONFIRMED`, `COMPLETED`
nếu chưa kiểm tra enum và code hiện tại.

## 4.6. Luồng tạo đơn hiện tại

``` mermaid
sequenceDiagram
    actor Guest as Khách
    participant Mobile as Web User Mobile
    participant API as NestJS Orders API
    participant Service as OrdersService
    participant DB as PostgreSQL
    participant RT as Socket.IO

    Guest->>Mobile: Xác định bàn, chọn món, gửi đơn
    Mobile->>API: POST /api/orders
    API->>Service: createOrder(dto)
    Service->>Service: Kiểm tra bàn và món
    Service->>Service: Kiểm tra số lượng/tình trạng món
    Service->>DB: Transaction lưu Order + OrderItems
    Service->>DB: Cập nhật bàn OCCUPIED
    DB-->>Service: Commit thành công
    Service->>RT: Phát order:new
    Service-->>Mobile: Trả thông tin đơn + trackingCode
```

Các điểm cần giữ nhất quán:

-   Backend là nơi xác nhận dữ liệu cuối cùng.
-   Backend kiểm tra bàn, món, số lượng và tính toán tổng tiền.
-   Đơn và các dòng món được lưu trong transaction cùng việc cập nhật
    trạng thái bàn theo source khảo sát.
-   Frontend nhận `trackingCode` để theo dõi đơn.

## 4.7. Xác thực và phân quyền

Backend có:

-   Passport JWT.
-   Access token.
-   Refresh token được hash và lưu database.
-   Refresh token gốc được trả qua cookie `httpOnly`.
-   Global `JwtAuthGuard` và `RolesGuard`.
-   Decorator `@Public()` để đánh dấu endpoint không yêu cầu JWT.
-   Decorator `@Roles()` để khai báo role.

**Tên role trong source:** tài liệu khảo sát ghi nhận enum backend sử
dụng `OWNER` và `STAFF`.

Không tự thay `OWNER` thành `ADMIN` trong code hoặc sơ đồ source. Nếu
tài liệu nghiệp vụ dùng từ "admin", có thể ghi chú rằng `OWNER` là role
tương ứng với người quản trị/chủ nhà hàng theo cách gọi nghiệp vụ, nhưng
cần chủ dự án xác nhận mapping chính thức.

`[TO-VERIFY]` Cần rà soát các route có decorator role bị comment hoặc
khai báo trùng, đặc biệt UsersController và thao tác toggle trạng thái
bàn.

## 4.8. Realtime

-   Namespace: `/orders`.
-   Client kết nối Socket.IO đến backend.
-   Các event đã được ghi nhận:
    -   `order:new`
    -   `order:status-changed`
    -   `table:status-changed`
    -   `menu:item-availability-changed`
-   Client customer gửi `join-order-tracking` kèm tracking code để tham
    gia room theo dõi đơn.

`[TO-VERIFY]` Source khảo sát chưa thấy bước xác thực user hoặc kiểm tra
order tồn tại trong handler join room. Đây là điểm cần đánh giá bảo mật,
không nên bỏ qua khi hoàn thiện hệ thống.

## 4.9. Tích hợp dịch vụ ngoài

### Object storage / S3

`[SOURCE-CONFIRMED]`

1.  Frontend gọi backend xin presigned URL.
2.  Backend tạo URL PUT có thời hạn (source ghi nhận 300 giây).
3.  Frontend upload file trực tiếp lên object storage bằng URL đó.
4.  URL ảnh được sử dụng trong dữ liệu món.

Không đưa thông tin access key/secret vào tài liệu.

### Email

`[SOURCE-CONFIRMED]` Backend dùng mail service/SMTP cho luồng OTP đặt
lại mật khẩu.

### Thanh toán

`[SOURCE-CONFIRMED]` Source có code tích hợp VNPay và các endpoint/luồng
liên quan đến thanh toán.

`[OWNER-CONFIRMED]` Chủ dự án cho biết VNPay hiện đang gặp lỗi và dự
định chuyển sang Stripe.

`[PLANNED]` Stripe là phương án dự kiến thay thế hoặc được tích hợp tiếp
theo; không được mô tả là đã tích hợp thành công cho dự án này nếu chưa
có source và kiểm thử xác nhận.

`[TO-VERIFY]` Luồng VNPay có vấn đề cần rà soát: source khảo sát ghi
nhận phần kiểm tra chữ ký IPN đang bị comment và browser return có đường
gọi logic IPN trước verify return URL. Không coi browser redirect là
bằng chứng thanh toán đáng tin cậy.

------------------------------------------------------------------------

# 5. Web Admin

## 5.1. Công nghệ

  Nhóm             Công nghệ
  ---------------- -----------------------------------------------
  Framework        Next.js 16.2.9
  UI               React 19.2.4
  Ngôn ngữ         TypeScript 5
  Styling          Tailwind CSS 4
  UI primitives    shadcn-style, Base UI, Radix-related
  Data table       TanStack React Table 8
  Chart            Recharts 3
  Authentication   Auth.js / NextAuth beta, Credentials Provider
  HTTP             Fetch wrapper tự xây dựng
  Realtime         Socket.IO Client 4
  QR               `qrcode` trong Backend; Admin hiển thị/tải ảnh PNG
  Notification     Sonner

## 5.2. Kiến trúc frontend

Web Admin sử dụng:

-   Next.js App Router.
-   Feature-based component organization.
-   Kết hợp Server Component và Client Component.
-   API service tập trung trong `src/services/`.
-   HTTP/socket wrapper trong `src/lib/`.
-   Hooks tái sử dụng trong `src/hooks/`.
-   UI nghiệp vụ trong `src/components/features/`.

Không có bằng chứng về Redux, Zustand hoặc TanStack Query trong Web
Admin theo khảo sát hiện tại. State chủ yếu được quản lý bằng React
state và custom hooks.

## 5.3. Các nhóm màn hình

  ---------------------------------------------------------------------------
  Nhóm                    Route                       Nghiệp vụ
  ----------------------- --------------------------- -----------------------
  Đăng nhập               `/login`                    Đăng nhập, quên mật
                                                      khẩu

  Dashboard               `/dashboard`                Doanh thu, món bán
                                                      chạy, biểu đồ

  Danh mục                `/list`                     CRUD danh mục

  Menu                    `/menu`                     CRUD món, upload ảnh,
                                                      trạng thái còn/hết

  Bàn                     `/tables`                   CRUD bàn, trạng thái
                                                      bàn, hiển thị/tải QR

  Đơn hàng                `/orders`                   Lịch sử, tìm kiếm, lọc,
                                                      chi tiết đơn

  Nhân viên               `/staffs`                   Quản lý tài khoản nhân
                                                      viên

  Bếp                     `/kitchen`                  Theo dõi đơn và chuyển
                                                      trạng thái phục vụ

  Thu ngân                `/cashier`                  Quản lý đơn, hủy, thanh
                                                      toán

  Hồ sơ                   `/profile`                  Cập nhật hồ sơ và mật
                                                      khẩu

  Kết quả thanh toán      `/cashier/payment-return`   UI trả về từ VNPay

  Chọn phân hệ nhân viên  `/select-role`              Chọn Bếp hoặc Thu ngân

  Test/demo               `/test-order`               Hỗ trợ thử luồng đặt
                                                      món/realtime; cần xác
                                                      nhận vai trò sản phẩm
  ---------------------------------------------------------------------------

## 5.4. Tích hợp backend

Web Admin gọi REST API NestJS qua fetch wrapper. Các nhóm endpoint
chính:

  -----------------------------------------------------------------------
  Nhóm                                Endpoint
  ----------------------------------- -----------------------------------
  Auth                                `/auth/*`

  Users                               `/users`

  Categories                          `/categories`

  Items                               `/items`, `/customer/items`

  Upload                              `/uploads/presigned-url`

  Tables                              `/tables`,
                                      `/tables/:id/toggle-status`

  Orders                              `/orders`, `/orders/:id/status`

  Payments                            `/payments/checkout-table`,
                                      `/payments/checkout-orders`,
                                      `/payments/:id/pay`,
                                      `/payments/vnpay-return`

  Reports                             `/reports/revenue`,
                                      `/reports/bestsellers`,
                                      `/reports/revenue/trend/*`
  -----------------------------------------------------------------------

Các endpoint trên là nhóm API được ghi nhận trong tài liệu khảo sát. Khi
triển khai thay đổi, phải đối chiếu controller và DTO thực tế trước khi
dùng.

## 5.5. Authentication

-   Auth.js Credentials Provider tiếp nhận thông tin đăng nhập.
-   Auth.js gọi NestJS `/auth/login`.
-   Frontend lấy profile và role từ backend.
-   Session JWT của Auth.js lưu thông tin phục vụ frontend.
-   `proxy.ts` điều hướng theo trạng thái đăng nhập và role.
-   Backend vẫn là nơi chịu trách nhiệm kiểm tra quyền thật.

Role backend ghi nhận là `OWNER` và `STAFF`; không tự đổi tên role khi
viết code.

## 5.6. QR ở Web Admin -- hiện trạng

`[SOURCE-CONFIRMED]`

-   Mỗi bàn có UUID nội bộ và mã công khai `miniUuid` riêng, duy nhất,
    gồm tiền tố `TB` và 8 ký tự ngẫu nhiên.
-   Web Admin tải ảnh PNG từ `GET /api/tables/:miniUuid/qr`; mã QR do
    backend sinh bằng thư viện `qrcode`, không lưu trên S3.
-   QR mã hóa URL `PUBLIC_API_BASE_URL/tables/join/:miniUuid`.
-   Endpoint tạo ảnh QR yêu cầu vai trò `OWNER` hoặc `STAFF`.
-   Các bàn đã có trước khi bổ sung cột mã công khai được gán mã khi
    danh sách bàn được tải; cột mới cho phép NULL để tương thích dữ liệu
    cũ, đồng thời có unique index.

------------------------------------------------------------------------

# 6. Web User Mobile

## 6.1. Công nghệ

  -----------------------------------------------------------------------
  Nhóm                                Công nghệ
  ----------------------------------- -----------------------------------
  UI                                  React 19

  Routing                             React Router 8

  SSR                                 React Router SSR

  Build                               Vite 8

  Ngôn ngữ                            TypeScript

  Styling                             Tailwind CSS 4

  UI                                  Radix UI, Tabler Icons, Sonner

  Server state                        TanStack React Query thông qua
                                      Agent-Native hooks

  Realtime                            Socket.IO Client

  Validation                          Zod

  Server actions                      Agent-Native actions

  Local framework DB layer            Drizzle ORM + PostgreSQL schema của
                                      framework

  Test                                Vitest

  Deploy config trong source          Netlify SSR configuration
  -----------------------------------------------------------------------

**Lưu ý:** Customer actions được khảo sát đang gọi NestJS qua
`customer-api.ts`. Không tự kết luận Drizzle database là database nghiệp
vụ chính của hệ thống. Cần xác minh riêng các phần code framework mẫu
hoặc tính năng phụ còn dùng Drizzle.

## 6.2. Loại ứng dụng

`[SOURCE-CONFIRMED]` Đây là mobile-first responsive web application có
SSR.

Chưa đủ bằng chứng để kết luận đây là PWA hoàn chỉnh vì khảo sát chưa
tìm thấy service worker, offline cache, install prompt và manifest được
liên kết đầy đủ.

## 6.3. Các màn hình

Web User Mobile có route chính `/`. Các màn hình nghiệp vụ được điều
khiển bằng state nội bộ:

-   Gia nhập bàn bằng QR hoặc nhập mã định danh.
-   Thực đơn.
-   Giỏ hàng.
-   Theo dõi đơn vừa đặt.
-   Danh sách đơn chưa thanh toán.

Không tự tạo URL riêng cho từng màn hình trên nếu chưa thay đổi source.

## 6.4. Luồng gọi API

Customer actions gọi adapter `customer-api.ts`, sau đó adapter gửi HTTP
request đến NestJS.

  ---------------------------------------------------------------------------------------------------------
  Action                       HTTP              Backend endpoint                         Mục đích
  ---------------------------- ----------------- ---------------------------------------- -----------------
  `list-menu`                  GET               `/api/customer/items`                    Lấy thực đơn

  `create-order`               POST              `/api/orders`                            Tạo đơn

  `list-active-table-orders`   GET               `/api/customer/tables/:tableId/orders`   Lấy đơn chưa
                                                                                          thanh toán theo
                                                                                          bàn
  ---------------------------------------------------------------------------------------------------------

Luồng chính:

``` mermaid
flowchart LR
    UI["React UI"] --> Hooks["Agent-Native action hooks"]
    Hooks --> Actions["Customer actions"]
    Actions --> Adapter["customer-api.ts"]
    Adapter --> API["NestJS REST API"]
    API --> DB[("PostgreSQL")]
    API --> Response["JSON response"]
    Response --> Adapter
    Adapter --> UI
```

## 6.5. QR và chọn bàn -- hiện trạng quan trọng

`[SOURCE-CONFIRMED]` Web User Mobile hỗ trợ gia nhập bàn theo hai cách:

1.  QR mở `GET /api/tables/join/:miniUuid`. Backend tra mã công khai,
    từ chối mã không hợp lệ hoặc bàn `CLOSED`, rồi chuyển hướng trình
    duyệt đến `CUSTOMER_APP_URL/?tableId=<UUID nội bộ>`.
2.  Khách nhập mã `TB` + 8 ký tự trong ứng dụng. Web User Mobile điều
    hướng trình duyệt tới đúng endpoint join như luồng QR.

Sau khi chuyển hướng, ứng dụng khách đọc `tableId` từ URL, lấy thông tin
bàn qua `GET /api/tables/:id` và vào thực đơn nếu bàn hợp lệ. Bàn
`OCCUPIED` vẫn có thể được gia nhập để gọi thêm món; bàn `CLOSED` không
được chấp nhận.

Không còn giao diện khách tìm/chọn bàn từ danh sách công khai và
endpoint `GET /api/customer/tables` đã được gỡ khỏi backend.

`[OWNER-CONFIRMED]` Quyết định loại bỏ:

-   Khách không đăng nhập **không được lựa chọn bàn từ danh sách công
    khai**.
-   Không xây dựng luồng tự liệt kê/công khai danh sách bàn để khách
    duyệt và chọn.
-   Khách không đăng nhập xác định bàn bằng một trong hai phương thức:
    1.  Quét mã QR của bàn để nhận đường dẫn gia nhập bàn.
    2.  Truy cập website và nhập mã định danh của bàn để gia nhập bàn.
-   Sau khi xác định bàn thành công, frontend lưu `tableId`, tên bàn và
    trạng thái bàn trong state để phục vụ luồng đặt món.

Đây là quyết định nghiệp vụ bắt buộc; source hiện đã triển khai hai
phương thức gia nhập bàn. Cần cấu hình URL công khai đúng cho từng môi
trường và kiểm thử chuyển hướng trên thiết bị thực tế trước khi khẳng
định hoạt động ở production.

## 6.6. State của khách hàng

Các state như màn hình hiện tại, bàn đang chọn, giỏ hàng, ghi chú món và
đơn vừa đặt được lưu trong React `useState`.

Không tìm thấy localStorage/sessionStorage cho giỏ hàng hoặc bàn trong
phần UI customer được khảo sát. Vì vậy không được khẳng định giỏ hàng
được khôi phục sau khi reload.

------------------------------------------------------------------------

# 7. Các luồng nghiệp vụ xuyên suốt hệ thống

## 7.1. Luồng đặt món hiện tại theo source

``` mermaid
sequenceDiagram
    actor Guest as Khách
    participant Mobile as Web User Mobile
    participant Backend as NestJS
    participant DB as PostgreSQL
    participant Socket as Socket.IO
    participant Admin as Web Admin / Bếp

    Guest->>Backend: Quét QR hoặc nhập mã (GET /tables/join/:miniUuid)
    Backend->>DB: Tra mã và kiểm tra trạng thái bàn
    Backend-->>Guest: 302 redirect đến Mobile với tableId
    Mobile->>Backend: GET /api/tables/:id
    Backend-->>Mobile: Thông tin bàn hợp lệ

    Guest->>Mobile: Xem menu
    Mobile->>Backend: GET /api/customer/items
    Backend-->>Mobile: Danh sách món

    Guest->>Mobile: Chọn món và gửi đơn
    Mobile->>Backend: POST /api/orders
    Backend->>Backend: Validate bàn, món, số lượng
    Backend->>DB: Transaction lưu đơn và order items
    Backend->>DB: Cập nhật trạng thái bàn
    Backend-->>Mobile: Order + trackingCode
    Backend->>Socket: order:new
    Socket-->>Admin: Thông báo đơn mới

    Admin->>Backend: Cập nhật trạng thái đơn
    Backend->>DB: Lưu trạng thái
    Backend->>Socket: order:status-changed
    Socket-->>Mobile: Cập nhật trạng thái đơn
```

## 7.2. Luồng nhân viên xử lý đơn

-   Web Admin nhận `order:new` để biết có đơn mới.
-   Staff (thu ngân) cập nhật trạng thái đơn thành PREPARING
-   Staff (bếp) xem đơn và cập nhật trạng thái đơn thành SERVED.
-   Backend kiểm tra chuyển trạng thái và lưu DB.
-   Backend phát `order:status-changed`.
-   Web Admin và Web User Mobile nhận sự kiện để cập nhật giao diện.

Chi tiết trạng thái phải tuân theo state machine ở mục 4.5.

## 7.3. Luồng upload ảnh

``` mermaid
sequenceDiagram
    participant Admin as Web Admin
    participant Backend as NestJS Uploads
    participant Storage as S3-compatible Storage

    Admin->>Backend: Xin presigned URL
    Backend-->>Admin: Presigned PUT URL
    Admin->>Storage: PUT file trực tiếp
    Storage-->>Admin: Upload result
    Admin->>Admin: Lưu URL ảnh vào dữ liệu món
```

## 7.4. Luồng gia nhập bàn bằng QR -- hiện trạng triển khai

`[SOURCE-CONFIRMED]` Mỗi bàn có một mã công khai ổn định `miniUuid`
được lưu trong PostgreSQL riêng với UUID nội bộ. Mã được sinh khi tạo
bàn; các bản ghi cũ được gán mã khi Backend tải danh sách bàn.

Backend sinh QR PNG theo yêu cầu từ URL đầy đủ được cấu hình bằng
`PUBLIC_API_BASE_URL`. URL trỏ đến endpoint công khai
`GET /api/tables/join/:miniUuid`. Khi mã hợp lệ và bàn không ở trạng
thái `CLOSED`, backend trả redirect đến `CUSTOMER_APP_URL` kèm UUID bàn
nội bộ. Web User Mobile đọc UUID đó, lấy thông tin bàn và mở thực đơn.

Khách cũng có thể nhập mã bàn trong ứng dụng; thao tác điều hướng dùng
cùng endpoint join với QR. Hai phương thức không yêu cầu khách đăng
nhập. Bàn `OCCUPIED` vẫn nhận lượt gia nhập để khách gọi thêm món.

Luồng đã được triển khai trong source:

``` mermaid
flowchart TD
    Owner["OWNER/STAFF quản lý bàn"] --> Table["Backend lưu UUID + miniUuid duy nhất"]
    Table --> QR["Web Admin tải QR PNG từ Backend"]
    QR --> URL["PUBLIC_API_BASE_URL/api/tables/join/miniUuid"]
    Guest["Khách quét QR hoặc nhập mã"] --> Join["GET /api/tables/join/:miniUuid"]
    Join --> Validate["Backend xác thực mã và trạng thái bàn"]
    Validate --> Redirect["302 đến CUSTOMER_APP_URL/?tableId=UUID"]
    Redirect --> Load["Mobile lấy thông tin bàn"]
    Load --> Menu["Hiển thị menu gắn với bàn"]
    Menu --> Order["Khách gửi đơn"]
    Order --> Backend["Backend lưu đơn và phát realtime"]
```

**Cấu hình cần có cho từng môi trường:**

-   `PUBLIC_API_BASE_URL`: URL backend công khai có tiền tố `/api`;
    mặc định local là `http://localhost:3000/api`.
-   `CUSTOMER_APP_URL`: URL Web User Mobile; mặc định local là
    `http://localhost:5173`.
-   `VITE_API_BASE_URL` của Web User Mobile phải trỏ đến backend có thể
    truy cập từ trình duyệt để nhập mã bàn và mở endpoint join.

URL local chỉ dùng để phát triển; môi trường production phải thay bằng
URL có thể truy cập từ thiết bị của khách. Việc xác minh DNS, HTTPS,
proxy và CORS trên môi trường triển khai vẫn cần kiểm thử riêng.

------------------------------------------------------------------------

# 8. Vai trò và quyền truy cập

## 8.1. Vai trò nghiệp vụ

Chủ dự án mô tả các nhóm người dùng nghiệp vụ:

-   Admin/chủ nhà hàng.
-   Nhân viên.
-   Khách hàng.

Trong source backend, role được ghi nhận là `OWNER` và `STAFF`. Khách
hàng không có tài khoản đăng nhập trong luồng customer đã khảo sát.

## 8.2. Mapping thuật ngữ

  -----------------------------------------------------------------------
  Thuật ngữ nghiệp vụ     Tên trong source        Trạng thái
  ----------------------- ----------------------- -----------------------
  Admin / Chủ nhà hàng    `OWNER`                 Cần chủ dự án xác nhận
                                                  đây là mapping chính
                                                  thức

  Nhân viên               `STAFF`                 Đã thấy trong source

  Khách hàng              Không có role login     Anonymous/guest theo
                          customer được thấy      luồng khảo sát
  -----------------------------------------------------------------------

Không tự tạo enum `ADMIN` hoặc `CUSTOMER` trong backend nếu chưa có
quyết định thay đổi.

## 8.3. Guest

`[SOURCE-CONFIRMED]` Web User Mobile không có luồng login/register khách
hàng được tìm thấy trong source.

`[OWNER-CONFIRMED]` Chủ dự án muốn khách quét QR và đặt món không cần
đăng nhập, không cần JWT.

`[OWNER-CONFIRMED]` Với khách chưa đăng nhập, hai phương thức xác định
bàn bắt buộc là:

-   Quét QR để nhận đường dẫn gia nhập bàn.
-   Trên website, nhập mã định danh của bàn để gia nhập bàn.

Không duy trì luồng khách không đăng nhập xem/chọn bàn từ danh sách
công khai.

Tuy nhiên, endpoint public phải được kiểm tra rõ bằng `@Public()` hoặc
cơ chế bypass guard. Không được mặc định mọi endpoint `/customer/*` tự
động public chỉ vì tên endpoint có chữ customer.

------------------------------------------------------------------------

# 9. Hạ tầng và trạng thái triển khai

## 9.1. Trạng thái do chủ dự án cung cấp

  -----------------------------------------------------------------------
  Hạng mục                            Trạng thái hiện tại
  ----------------------------------- -----------------------------------
  VPS                                 Chưa triển khai

  Domain                              Chưa có

  Backend                             Có source NestJS

  Web Admin                           Có source

  Web User Mobile                     Có source

  PostgreSQL                          Được cấu hình trong backend source;
                                      trạng thái production cần xác nhận

  S3/object storage                   Chủ dự án cho biết đã có storage;
                                      cần kiểm tra lại cấu hình kết nối
                                      thực tế

  Email SMTP                          Có tích hợp trong source; trạng
                                      thái vận hành thực tế cần xác nhận

  VNPay                               Có code trong source, chủ dự án cho
                                      biết đang lỗi

  Stripe                              Dự định chuyển sang Stripe; chưa
                                      coi là đã hoàn thành

  Docker                              Có Dockerfile/compose trong source
                                      backend; không đồng nghĩa đã triển
                                      khai production
  -----------------------------------------------------------------------

## 9.2. Nguyên tắc mô tả triển khai

-   Có Dockerfile không đồng nghĩa ứng dụng đã chạy trên VPS.
-   Có cấu hình Netlify trong frontend không đồng nghĩa đã deploy thành
    công.
-   Có biến môi trường không đồng nghĩa dịch vụ ngoài đã kết nối đúng.
-   Có code tích hợp payment không đồng nghĩa giao dịch đã được kiểm thử
    thành công.
-   Không ghi domain, IP, thông tin database hoặc secret nếu chủ dự án
    chưa cung cấp và cho phép sử dụng.

------------------------------------------------------------------------

# 10. Các vấn đề kỹ thuật cần theo dõi

Các mục sau là phát hiện từ khảo sát source, chưa phải kết quả kiểm thử
runtime.

  ------------------------------------------------------------------------------
  Mã                Vấn đề                  Khu vực           Việc cần làm
  ----------------- ----------------------- ----------------- ------------------
  R-01              `synchronize: true`     Backend           Xác nhận chiến
                    trong cấu hình TypeORM                    lược quản lý
                                                              schema/migration
                                                              trước production

  R-02              Role OWNER ở            Backend           Kiểm tra quyền
                    UsersController có                        thực tế và yêu cầu
                    decorator bị comment                      nghiệp vụ

  R-03              Toggle trạng thái bàn   Backend           Kiểm tra metadata
                    có hai decorator                          và quyền mong muốn
                    `@Roles` liên tiếp                        

  R-04              Xác minh chữ ký VNPay   Backend Payment   Rà soát bảo mật và
                    IPN có đoạn bị comment                    tính đúng đắn
                                                              trước khi dùng

  R-05              Browser return gọi      Backend Payment   Kiểm tra lại thứ
                    logic IPN trước verify                    tự xác minh
                    return URL                                

  R-06              Socket join tracking    Backend Realtime  Đánh giá nguy cơ
                    nhận tracking code từ                     truy cập room trái
                    client, chưa thấy                         phép
                    auth/ownership check                      

  R-07              Query menu khách chưa   Backend Items     Xác nhận cách hiển
                    thấy lọc `isRemain`                       thị món hết hàng

  R-08              Enum `PaymentMethod`    Backend           Kiểm tra
                    được khai báo lặp trong                   source/build hiện
                    tài liệu khảo sát                         tại

  R-09              Seed có log             Backend           Không để lộ secret
                    `SEED_ADMIN_PASSWORD`                     trong log

  R-10              Luồng QR/join đã được   Admin + Customer  Smoke test với
                    triển khai trong source;                   URL production
                    cần xác minh URL môi
                    trường thực tế

  R-11              QR và nhập mã đều dùng  Customer          Kiểm thử end-to-end
                    endpoint join; cần                       trên thiết bị thực
                    kiểm thử trên thiết bị                    tế và production

  R-12              Giỏ hàng và bàn đang    Customer          Quyết định có cần
                    chọn chỉ ở React state                    persistence hay
                                                              không

  R-13              Drizzle schema tồn tại  Customer          Xác định phần
                    nhưng customer actions                    Drizzle nào còn
                    gọi NestJS                                được sử dụng

  R-14              PWA chưa có bằng chứng  Customer          Không gọi là PWA
                    service worker/offline                    hoàn chỉnh nếu
                                                              chưa bổ sung

  R-15              Một số route/test và    Admin             Rà soát trước khi
                    quyền truy cập chưa rõ                    chốt tài liệu chức
                                                              năng
  ------------------------------------------------------------------------------

Không tự động sửa tất cả vấn đề trên. Mỗi thay đổi cần xác định phạm vi,
tác động và được chủ dự án chấp thuận.

------------------------------------------------------------------------

# 11. Những quyết định kiến trúc cần giữ nhất quán

Trừ khi có quyết định thay đổi rõ ràng, AI cần tuân thủ:

1.  Backend hiện tại là NestJS Modular Monolith, chưa phải
    microservices.
2.  PostgreSQL là database nghiệp vụ chính được backend sử dụng qua
    TypeORM.
3.  Web Admin và Web User Mobile là hai frontend riêng, cùng tích hợp
    với backend.
4.  Backend REST API có prefix `/api`.
5.  Realtime sử dụng Socket.IO namespace `/orders`.
6.  UUID bàn là định danh bàn; không tự thay bằng tên bàn hoặc ID khác.
7.  `trackingCode` được dùng trong luồng theo dõi đơn.
8.  Entity `OrderItem` lưu `price_at_order`; phải bảo toàn giá lịch sử.
9.  Role trong source là `OWNER` và `STAFF`; mapping `ADMIN` ↔ `OWNER`
    cần được xác nhận.
10. Customer hiện là anonymous trong luồng đã khảo sát.
11. Khách không đăng nhập không được phép xác định bàn bằng danh sách
    công khai; hai phương thức là QR và nhập mã định danh.
12. UUID nội bộ vẫn là định danh cơ sở dữ liệu. `miniUuid` (mã `TB` +
    8 ký tự) là mã công khai được dùng trong QR và endpoint join.
13. VNPay có trong source nhưng đang gặp lỗi theo thông tin chủ dự án;
    Stripe là kế hoạch.
14. Chưa triển khai VPS và chưa có domain theo thông tin chủ dự án.
15. Không để lộ secret trong tài liệu, prompt, log hoặc báo cáo.

------------------------------------------------------------------------

# 12. Danh sách cần xác nhận để hoàn thiện tài liệu

Đây là backlog câu hỏi, không phải giả định đã có câu trả lời.
| Mã | Câu hỏi cần chốt | Lý do |
|---|---|---|
| Q-01 | `OWNER` có phải tên role chính thức tương ứng với Admin/chủ nhà hàng không? | Thống nhất thuật ngữ nghiệp vụ và code |
| Q-02 | Các URL `PUBLIC_API_BASE_URL`, `CUSTOMER_APP_URL` và `VITE_API_BASE_URL` đã được cấu hình đúng cho từng môi trường triển khai chưa? | Đảm bảo QR, redirect và nhập mã hoạt động từ thiết bị khách |
| Q-03 | Môi trường production sẽ dùng domain/HTTPS và CORS origin nào cho Backend và Web User Mobile? | Kiểm thử luồng QR/join trên môi trường triển khai |
| Q-04 | Guest có được gọi tất cả customer endpoints không cần JWT? | Chốt public API và bảo mật |
| Q-05 | Thanh toán hiện tại theo bàn, theo đơn hay hỗ trợ cả hai trong nghiệp vụ cuối cùng? | Đồng bộ luồng cashier/payment |
| Q-06 | Stripe sẽ thay hoàn toàn VNPay hay hỗ trợ nhiều gateway? | Tránh thiết kế payment sai phạm vi |
| Q-07 | Database hiện tại có chạy migration hay dựa vào TypeORM `synchronize`? | Chuẩn bị triển khai |
| Q-08 | Drizzle trong Web User Mobile có còn được sử dụng cho chức năng nghiệp vụ nào không? | Làm rõ data ownership |
| Q-09 | Có cần lưu giỏ hàng/bàn đã chọn qua lần reload không? | Quyết định persistence |
| Q-10 | Có cần PWA/offline/install hay chỉ cần responsive web? | Chốt phạm vi frontend |
| Q-11 | Có cần xác thực hoặc cơ chế bảo vệ Socket.IO tracking room? | Rà soát bảo mật realtime |
| Q-12 | VPS, domain và môi trường production sẽ được chọn/cấu hình như thế nào? | Lập tài liệu triển khai sau này |

------------------------------------------------------------------------

# 13. Quy tắc dành cho AI khi thực hiện các công việc tiếp theo

## 13.1. Khi phân tích source code

-   Xác định đúng project: backend, web-admin hay web-user-mobile.
-   Trước khi kết luận, tìm controller/service/entity hoặc
    component/action tương ứng.
-   Đối chiếu cả hai phía frontend và backend đối với API tích hợp.
-   Ghi rõ file hoặc vị trí source làm căn cứ nếu có thể.
-   Phân biệt code tồn tại với code đã chạy thành công.
-   Nếu phát hiện khác biệt với tài liệu này, nêu rõ khác biệt và đề
    nghị cập nhật.

## 13.2. Khi đề xuất kiến trúc hoặc viết code

-   Ưu tiên tận dụng kiến trúc và convention hiện tại.
-   Không tự ý thêm microservices, Redis, Kafka, RabbitMQ, API Gateway
    hoặc database mới nếu chưa có yêu cầu.
-   Không tạo entity hoặc API trùng chức năng trước khi kiểm tra source
    hiện tại.
-   Không chuyển nghiệp vụ quan trọng sang frontend.
-   Bảo đảm backend vẫn validate dữ liệu và quyền truy cập.
-   Với thay đổi payment, phải phân biệt trạng thái tạo yêu cầu thanh
    toán, trạng thái giao dịch ở gateway và trạng thái đơn hàng.
-   Với QR, phải phân biệt QR chứa UUID thuần và QR chứa URL deep link.
-   Với realtime, phải thống nhất namespace, event name và payload giữa
    backend và hai frontend.

## 13.3. Khi viết báo cáo khóa luận

-   Dùng văn phong tiếng Việt rõ ràng, thực tế, phù hợp báo cáo sinh
    viên.
-   Bám sát source và phạm vi dự án.
-   Không quảng bá hệ thống có tính năng chưa triển khai.
-   Có thể tách nội dung thành: kiến trúc hiện tại, luồng nghiệp vụ hiện
    tại, hạn chế và hướng phát triển.
-   Không biến phát hiện rủi ro từ code thành khẳng định hệ thống đã bị
    khai thác hoặc đã xảy ra sự cố.
-   Khi cần sơ đồ, ưu tiên Mermaid để dễ chỉnh sửa và đồng bộ với
    source.

------------------------------------------------------------------------

# 14. Tài liệu nguồn đã dùng để tổng hợp

Bản tổng hợp này được xây dựng từ ba tài liệu khảo sát source:

1.  **Tài liệu kiến trúc logic backend.md** -- khảo sát NestJS, module,
    entity, API, auth, realtime, payment và các vấn đề cần xác minh.
2.  **Tài liệu kiến trúc logic front-web-admin.md** -- khảo sát Next.js
    Admin, routes, component, API integration, auth, QR và realtime.
3.  **Tài liệu kiến trúc logic front-web-user.md** -- khảo sát React
    mobile web, customer actions, gia nhập bàn, đặt món, state, QR và
    realtime.

Thông tin về VPS, domain, S3, VNPay và kế hoạch Stripe được phân loại
riêng là thông tin do chủ dự án cung cấp, không mặc nhiên coi là kết quả
kiểm chứng source.

------------------------------------------------------------------------

# 15. Nguyên tắc cập nhật phiên bản

Khi có thay đổi kiến trúc, hãy cập nhật tài liệu theo cấu trúc:

-   **Ngày cập nhật:**
-   **Người/AI cập nhật:**
-   **Phần thay đổi:**
-   **Lý do:**
-   **Bằng chứng source hoặc quyết định của chủ dự án:**
-   **Ảnh hưởng đến backend:**
-   **Ảnh hưởng đến Web Admin:**
-   **Ảnh hưởng đến Web User Mobile:**
-   **Các sơ đồ/bảng cần cập nhật:**

Không xóa lịch sử quyết định quan trọng nếu việc đó khiến AI sau này
không phân biệt được kiến trúc cũ và mới.

# Kết luận của chủ sở hữu sau khi đối chiếu tài liệu với mã nguồn thực tế:

Tài liệu hiện có **mô tả kiến trúc đặt món nhà hàng**: backend NestJS dạng modular monolith, hai frontend, luồng gia nhập bàn bằng QR/mã định danh đã được triển khai trong source và các thông tin về VNPay được phân biệt với kế hoạch Stripe. QR/join cần kiểm thử với URL của môi trường triển khai trước khi xác nhận vận hành production. Cách tách nhãn `SOURCE`, `OWNER`, `PLANNED`, `TO-VERIFY` cũng phù hợp.

**Quyết định nghiệp vụ mới:** loại bỏ phương thức khách không đăng nhập
lựa chọn bàn từ danh sách công khai. Khách xác định bàn bằng quét mã QR
để nhận đường dẫn gia nhập hoặc truy cập website để nhập mã định danh
bàn.

Tuy vậy, chưa nên coi tài liệu là nguồn duy nhất để AI dựa vào mà không kiểm tra thêm. Có ba điểm lớn cần cập nhật: **đường dẫn dự án hiện tại**, **Agent-Native/Drizzle trong ứng dụng khách**, và **một số rủi ro quyền truy cập/thanh toán cần mô tả cụ thể hơn**.

## Các đối chiếu quan trọng

1. **Đường dẫn ứng dụng trong tài liệu đã cũ.** Tài liệu mô tả `frontend/web-admin` và `frontend/web-mobile-user`, trong khi checkout hiện có `frontend/admin-web` và `frontend/user-mobile-web`. Git đang ghi nhận nhiều thay đổi chưa commit, gồm các thư mục cũ bị xóa và thư mục mới chưa được theo dõi. Vì vậy, tên thư mục mới là hiện trạng của working tree, nhưng chưa nên xem việc chuyển đổi là đã ổn định.

2. **Mobile app có thêm lớp Agent-Native, không chỉ là storefront.** Ứng dụng có Agent-Native chat plugin và action registry tại `agent-chat.ts`, cùng lớp auth và cấu hình plugin tại `auth.ts` và `config.ts`. Nên ghi rõ đây là năng lực của ứng dụng; việc mô hình/provider AI có được cấu hình và vận hành thực tế hay không vẫn cần xác minh.
**suy nghĩ của chủ sở hữu về lớp Agent-Native**: user-mobile-web được xây dựng bằng AI nên Agent-Native được thêm vào giúp hỗ trợ test ứng dụng chứ không có công dụng thực tế đối với hệ thống

3. **Mô tả Drizzle hiện chưa phản ánh hết source.** Tài liệu nói customer actions gọi NestJS và Drizzle có thể chỉ là phần phụ. Nhưng `list-orders.ts` đọc dữ liệu qua `server/db.ts`, và `schema.ts` định nghĩa riêng `orders`, `order_items`, `menu_items`. Các bảng này có cấu trúc khác entity TypeORM của backend, ví dụ `order.entity.ts`. Chưa đủ bằng chứng để kết luận chúng dùng chung hay khác máy chủ database; tài liệu nên ghi đây là **hai đường truy cập/mô hình dữ liệu**, và xác minh database thực tế để tránh hiểu nhầm hoặc xung đột schema.

4. **Luồng xác định bàn đã được thay đổi theo quyết định nghiệp vụ.** QR hiện mã hóa URL join với `miniUuid`, còn Mobile cho phép nhập mã và đọc UUID nội bộ sau redirect. Endpoint liệt kê bàn công khai đã được loại bỏ. Cần kiểm thử cả hai phương thức bằng URL của môi trường triển khai; không khôi phục lựa chọn bàn từ danh sách công khai.

5. **Rủi ro phân quyền Users cần được nêu rõ hơn.** Trong `users.controller.ts`, `@Roles(Role.OWNER)` đang bị comment; `RolesGuard` cho phép mọi người dùng đã xác thực đi qua route nếu không có `@Roles`. Đây là hành vi thấy được từ source và nên được ưu tiên xác minh theo yêu cầu nghiệp vụ, thay vì chỉ ghi chung là “cần rà soát”.

6. **Phần VNPay trong tài liệu đúng hướng nhưng còn thiếu một chi tiết quan trọng.** `orders.service.ts` có bước xác minh chữ ký IPN bị comment; `handleVnpayReturn` gọi xử lý IPN trước khi xác minh return URL ở `dòng 459`. Trong `payments.controller.ts`, không thấy endpoint HTTP riêng cho IPN. Nên ghi rõ điều này như rủi ro về tính đúng đắn của thanh toán, chưa khẳng định đã xảy ra sự cố.

## Các điểm đã kiểm tra và nhìn chung khớp

- Prefix `/api`, Swagger `/api/docs`, CORS và validation được cấu hình trong `main.ts`.
- Backend dùng TypeORM/PostgreSQL và đang bật `synchronize: true` trong `app.module.ts`; cảnh báo production ở tài liệu là phù hợp.
- Socket.IO dùng namespace `/orders`; handler `join-order-tracking` tham gia room theo tracking code ở `realtime.gateway.ts`. Nhận xét trong tài liệu rằng chưa thấy xác thực/kiểm tra quyền join room là phù hợp với đoạn code này.
- Tài liệu thận trọng về PWA là đúng: có `manifest.json`, nhưng chỉ có manifest chưa chứng minh PWA đã hoàn chỉnh.
- Backend có hai khai báo `PaymentMethod` trong `enums.ts`, đúng với mục cần rà soát trong tài liệu.
- `main.ts` ghi OpenAPI ra `openapi.json` khi khởi động; khi đối chiếu API, controller và DTO nên được xem là căn cứ chính, còn file OpenAPI cần được giữ đồng bộ.

## Owner-confirmed business decisions and optional enhancements

**Ngày xác nhận:** 29/11/2026

**Nguồn xác nhận:** Chủ dự án.

Các nội dung dưới đây ghi nhận những quyết định nghiệp vụ được xác nhận trong quá trình phân tích yêu cầu và xây dựng báo cáo tiến độ đồ án tốt nghiệp.

Những quyết định này được ưu tiên áp dụng khi có sự khác biệt với yêu cầu nghiệp vụ trong tài liệu SRS cũ. Tuy nhiên, các quyết định về yêu cầu nghiệp vụ không được sử dụng để khẳng định chức năng đã được triển khai nếu chưa có căn cứ xác nhận tương ứng.

### BD-01. Điều kiện thanh toán đơn hàng

**Classification:** Owner-confirmed requirement.

- Đơn hàng chỉ được phép thanh toán sau khi hoàn tất quá trình chuẩn bị và phục vụ món ăn.
- Trạng thái hợp lệ trước khi thanh toán là `SERVED`.
- Sau khi kết quả thanh toán được xác nhận thành công, đơn hàng được chuyển sang trạng thái `PAID`.
- Không cho phép thanh toán đối với đơn hàng đang ở trạng thái `NEW`, `PREPARING` hoặc `CANCEL`.
- Không cho phép thanh toán lại đơn hàng đã ở trạng thái `PAID`.

Chức năng trả trước không thuộc phạm vi nghiệp vụ bắt buộc tại thời điểm hiện tại.

### BD-02. Phạm vi thanh toán

**Classification:** Owner-confirmed requirement / Owner-confirmed implementation.

Phạm vi thanh toán hiện tại được xác định ở cấp độ từng đơn hàng (Order-level Payment).

- Mỗi lần thanh toán được thực hiện đối với một đơn hàng cụ thể.
- Một bàn ăn có thể phát sinh nhiều đơn hàng độc lập.
- Khách hàng có thể thanh toán lần lượt từng đơn hàng.
- Hệ thống hỗ trợ hai hình thức thanh toán: thanh toán trực tuyến và thanh toán tại quầy.

Các chức năng gộp đơn hàng, lựa chọn nhiều đơn hàng để thanh toán cùng lúc và thanh toán toàn bộ đơn hàng tại bàn được xác định là các hướng mở rộng không bắt buộc.

Việc xác nhận phạm vi thanh toán hiện tại không đồng nghĩa với việc tất cả phương thức thanh toán đã hoạt động ổn định.

### BD-03. Hủy đơn hàng

**Classification:** Owner-confirmed requirement.

- Đơn hàng chưa thanh toán có thể được hủy theo các quy tắc chuyển đổi trạng thái hợp lệ.
- Nhân viên có quyền thực hiện hủy đơn hàng thông qua phân hệ Thu ngân.
- Khi thực hiện hủy đơn hàng, người thực hiện bắt buộc phải cung cấp lý do hủy.
- Lý do hủy cần được lưu trữ cùng thông tin đơn hàng để phục vụ việc tra cứu và quản lý.
- Đơn hàng đã hủy được chuyển sang trạng thái `CANCEL`.
- Đơn hàng đã hủy không được tiếp tục xử lý, thanh toán hoặc tính vào doanh thu.
- Không cho phép hủy đơn hàng đã thanh toán.

### BD-04. Xử lý trường hợp khách hàng rời bàn khi chưa thanh toán

**Classification:** Owner-confirmed requirement.

Trường hợp khách hàng đã rời bàn nhưng vẫn còn đơn hàng chưa thanh toán được xử lý thông qua nghiệp vụ hủy đơn hàng.

- Nhân viên thực hiện hủy các đơn hàng chưa thanh toán còn tồn tại của lượt khách.
- Người thực hiện bắt buộc cung cấp lý do hủy phù hợp với tình huống thực tế.
- Thông tin đơn hàng đã hủy vẫn được lưu trữ trong hệ thống.
- Sau khi không còn đơn hàng đang hoạt động, bàn ăn có thể được chuyển về trạng thái trống để phục vụ lượt khách tiếp theo.

Hệ thống không xây dựng nghiệp vụ quản lý công nợ khách hàng riêng cho trường hợp này trong phạm vi hiện tại.

### BD-05. Xóa mềm dữ liệu món ăn

**Classification:** Owner-confirmed requirement.

Đối với món ăn đã xuất hiện trong lịch sử đơn hàng, hệ thống áp dụng cơ chế xóa mềm (Soft Delete) thay vì xóa vật lý dữ liệu khỏi cơ sở dữ liệu.

- Món ăn bị xóa mềm không tiếp tục xuất hiện trong thực đơn đang phục vụ khách hàng.
- Khách hàng không được tạo đơn hàng mới chứa món ăn đã bị xóa mềm.
- Dữ liệu món ăn và các mối liên hệ cần thiết với lịch sử đơn hàng được bảo toàn.
- Việc xóa mềm không được làm thay đổi giá trị của các đơn hàng đã được tạo.
- Các đơn hàng trong lịch sử vẫn phải có khả năng hiển thị thông tin món ăn tương ứng.

Chi tiết kỹ thuật triển khai cơ chế xóa mềm cần được đối chiếu với mô hình dữ liệu và mã nguồn thực tế.

### BD-06. Chính sách mật khẩu và quản lý phiên đăng nhập

**Classification:** Owner-confirmed implementation.

Chức năng đổi mật khẩu và cơ chế thu hồi phiên đăng nhập đã được triển khai trong hệ thống hiện tại.

Không xác định đây là nhóm chức năng chưa triển khai.

Các chi tiết về điều kiện đổi mật khẩu, vòng đời token, phạm vi thu hồi phiên đăng nhập và các trường hợp kích hoạt thu hồi phiên cần được mô tả dựa trên mã nguồn thực tế.

### BD-07. Phạm vi nghiệp vụ của nhân viên

**Classification:** Owner-confirmed requirement.

Người dùng có vai trò `STAFF` được phép sử dụng cả phân hệ Bếp và phân hệ Thu ngân.

Phạm vi nghiệp vụ bao gồm:

- Tiếp nhận và theo dõi đơn hàng.
- Xem thông tin chi tiết đơn hàng.
- Cập nhật trạng thái đơn hàng.
- Hủy đơn hàng theo quy tắc nghiệp vụ.
- Thực hiện và xác nhận thanh toán tại quầy.

Bếp và Thu ngân là hai phân hệ nghiệp vụ dành cho nhân viên, không phải hai vai trò phân quyền độc lập.

### Optional enhancements

Các chức năng dưới đây được xác định là phù hợp để mở rộng nếu thời gian thực hiện đồ án cho phép. Chúng không thuộc phạm vi bắt buộc phải hoàn thành và không được sử dụng làm tiêu chí đánh giá thiếu sót của sản phẩm hiện tại.

| ID | Chức năng | Mô tả | Phạm vi |
|---|---|---|---|
| OE-01 | Trả trước (Prepayment) | Cho phép khách hàng thanh toán trước khi đơn hàng hoàn tất quá trình phục vụ. | Optional |
| OE-02 | Gộp đơn hàng (Merge Orders) | Cho phép gộp nhiều đơn hàng theo quy tắc nghiệp vụ phù hợp. | Optional |
| OE-03 | Thanh toán nhiều đơn hàng (Multi-order Payment) | Cho phép lựa chọn nhiều đơn hàng và thực hiện thanh toán trong một giao dịch. | Optional |
| OE-04 | Thanh toán toàn bộ bàn (Table-level Payment) | Cho phép thanh toán toàn bộ các đơn hàng đủ điều kiện tại một bàn trong một lần thực hiện. | Optional |

Các chức năng mở rộng cần được phân tích và thiết kế bổ sung trước khi triển khai, đảm bảo không làm ảnh hưởng đến tính nhất quán của dữ liệu, vòng đời đơn hàng và các quy tắc thanh toán hiện có.