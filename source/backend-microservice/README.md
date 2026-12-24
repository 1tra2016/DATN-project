[Distributed tracing với OpenTelemetry và Jaeger](TRACING.md)

# Backend nhà hàng – REST, RabbitMQ và Socket.IO

Mỗi thư mục dưới đây là một project riêng. NestJS khởi động từ main.ts và nạp AppModule cố định. Mỗi service có package.json, package-lock.json, Dockerfile, cấu hình TypeScript, biến môi trường và schema riêng. Không cần chọn service bằng biến SERVICE. Thư mục gốc chỉ điều phối lệnh và kiểm thử tích hợp.

| Project | Điểm khởi động | Module gốc | Cổng Node mẫu |
|---|---|---|---|
| Identity | [main.ts](identity-service/src/main.ts) | [AppModule](identity-service/src/app.module.ts) | 39101 |
| Catalog | [main.ts](catalog-service/src/main.ts) | [AppModule](catalog-service/src/app.module.ts) | 39102 |
| Ordering | [main.ts](ordering-service/src/main.ts) | [AppModule](ordering-service/src/app.module.ts) | 39103 |
| Gateway | [Nginx](gateway/default.conf) | [Swagger](gateway/openapi.json) | 3000 qua Compose |

| Tiến trình | API sau tiền tố /api | Dữ liệu sở hữu |
|---|---|---|
| identity | auth, users | Người dùng, refresh token, mã đặt lại mật khẩu. Gửi OTP qua SMTP. |
| catalog | categories, items, customer/items, uploads | Danh mục, món, ảnh và thông báo tình trạng món trên /socket.io/menu/. |
| ordering | tables, orders, customer/tables, reports | Bàn, đơn, dòng món, yêu cầu hủy và giữ chỗ. Phát Socket.IO tại namespace /orders. |
| payment | payments | Giao dịch, khoản thu và đối soát. |

Nginx chuyển tiếp qua một cổng ở 127.0.0.1, giữ URL, cookie và nội dung webhook. Đường dẫn nội bộ không nằm trong danh sách chuyển tiếp. Các mạng lưu trữ tách biệt. Mỗi backend chỉ kết nối mạng của database mình sở hữu. Gateway dùng bản OpenAPI lưu trong gateway/openapi.json để phục vụ Swagger UI chung.

## Chuẩn bị RabbitMQ

Khi đã có .env gốc, chạy `npm run broker:init` rồi `npm run broker:up` trước khi dùng local hoặc infra. Nếu dùng RabbitMQ cài trực tiếp, điền cấu hình kết nối và bỏ qua broker:up. Xem [migration cho database hiện có, vận hành và kiểm thử](MESSAGING.md).

## Chạy từng service ở chế độ phát triển

Từ source/backend-microservice, mở bốn terminal PowerShell. Chạy lệnh đầu trước và giữ terminal đó mở. Lệnh này chỉ khởi động PostgreSQL và gateway, đồng thời tạo .env cho project còn thiếu từ cấu hình gốc. Các tệp .env có sẵn được giữ nguyên.

```powershell
npm run infra
npm --prefix identity-service run start:dev
npm --prefix catalog-service run start:dev
npm --prefix ordering-service run start:dev
```

Dừng bằng Ctrl+C trong từng terminal, dừng infra cuối cùng. Không chạy đồng thời với npm run local.

## Chạy cả cụm trên Windows không dùng Docker

Dùng Node.js 24 và PostgreSQL 18. Nếu cần, đặt PG_BIN trỏ đến thư mục chứa initdb.exe và pg_ctl.exe. Trên máy mới chạy npm run setup, node scripts/init.cjs (khi chưa có .env) và npm run build.

- Bật bằng `npm run local`. Dừng bằng Ctrl+C hoặc chạy `New-Item -ItemType File -Path .local-run/stop` từ PowerShell tại backend-microservice.
- Gateway Node.js tại http://127.0.0.1:3000/api/docs/ dùng các quy tắc định tuyến nghiệp vụ của Nginx. Tránh chạy hai gateway trên cổng 3000.
- PostgreSQL riêng tại 127.0.0.1:55938 có ba database. Dữ liệu giữ trong .local-run/data. Cấu hình lấy từ .env gốc theo danh sách biến của từng .env.example. Không chia sẻ .local-run vì có thông tin đăng nhập.
- Database mới chỉ có schema, chưa có tài khoản hay dữ liệu nhà hàng. Cổng 5432 và dữ liệu backend cũ được giữ nguyên.

## Khởi động môi trường thử nghiệm

Chạy lệnh trong source/backend-microservice với Docker Compose. Mỗi image tự cài dependency bằng npm ci. Máy chạy Compose không cần cài package của từng project. Tệp .env đã được tạo riêng cho máy hiện tại. Trên máy mới, chạy node scripts/init.cjs một lần khi chưa có .env. Script tạo khóa và mật khẩu ngẫu nhiên, từ chối ghi đè. Giữ các giá trị này khi dùng lại volume. Có thể đặt GATEWAY_PORT=3100 nếu cổng 3000 đang được backend cũ sử dụng. Khi đổi cổng cần chỉnh cả PUBLIC_API_BASE_URL, VNPAY_RETURN_URL và URL API của frontend thử nghiệm.

```powershell
docker compose up -d --build
docker compose ps
docker compose logs --tail 50 identity catalog ordering
```

Truy cập http://localhost:3000/api/docs/ sau khi cả ba tiến trình healthy. Các tệp *-service/migrations/001-schema.sql khởi tạo schema trên volume trống. DB_SYNC mặc định tắt. Không gắn volume cũ vào cụm thử nghiệm. Không có dữ liệu thật được nhập tự động.

Để tạo tài khoản OWNER đầu tiên, đặt OWNER_EMAIL và OWNER_PASSWORD trong môi trường shell (mật khẩu tối thiểu 12 ký tự), sau đó chạy lệnh dưới đây. Lệnh không sửa tài khoản đã tồn tại.

```powershell
docker compose exec -e OWNER_EMAIL -e OWNER_PASSWORD identity node scripts/owner.cjs
```

Tạo bàn, danh mục và món qua Web Admin hoặc API. Dừng bằng docker compose down để giữ dữ liệu. Các giá trị SMTP, S3 và VNPay trong cấu hình mẫu chỉ dùng để khởi động. Stripe cần khóa và webhook secret riêng. VNPay kế thừa chế độ thử nghiệm. Không sử dụng cấu hình này cho giao dịch thật.

Để cập nhật riêng Ordering sau khi sửa mã, chạy lệnh sau khi cụm đã hoạt động.

```powershell
docker compose up -d --build --no-deps ordering
```

## Chạy trực tiếp bằng Node.js 24

Ở thư mục gốc, npm run setup cài các thư viện kiểm thử tích hợp và chạy npm ci cho cả ba project. npm run build biên dịch lần lượt ba ứng dụng. Có thể làm việc riêng trong một project mà không dùng lệnh gốc.

```powershell
cd identity-service
npm ci
npm run build
npm test
npm start
```

Trước khi chạy npm start trên máy mới, sao chép .env.example của project thành .env và điền thông tin kết nối database riêng. Áp dụng các tệp SQL trong migrations theo thứ tự số cho database trống. Các cổng 5433–5435 là ví dụ cho PostgreSQL cục bộ. Compose không công khai cổng database. Dùng hai khóa JWT riêng cho Identity. Catalog và Ordering cần cùng INTERNAL_KEY ngẫu nhiên dài ít nhất 32 ký tự. Nếu chạy ngoài Compose, cấu hình địa chỉ HTTP theo máy thực tế. Tệp .env ở gốc là cấu hình của Compose, không tự truyền vào npm start của từng project.

## Giao tiếp và lỗi

- Identity ký access token RS256 có thời hạn 15 phút, gồm sub, role và fullName. Catalog, Ordering và Payment kiểm tra chữ ký, thời hạn, issuer và audience tại chỗ rồi áp dụng RolesGuard. Quyền đã cấp có thể còn hiệu lực tối đa 15 phút sau khi khóa tài khoản hoặc đổi vai trò. Identity kiểm tra tài khoản khi làm mới phiên.
- Khi nâng cấp, chạy node scripts/access-keys.cjs từ thư mục backend trước khi khởi động lại các service. Script giữ lại cặp khóa hiện có hoặc tạo cặp RSA mới trong .env. Chỉ Identity nhận JWT_ACCESS_PRIVATE_KEY_B64 và JWT_REFRESH_SECRET. Các service khác chỉ nhận JWT_ACCESS_PUBLIC_KEY_B64. Không đưa .env vào Git. Người dùng cần đăng nhập lại sau khi chuyển đổi.
- Ordering gọi POST /api/internal/items một lần cho các mã món khác nhau trước khi ghi đơn. Khoảng chờ tối đa là 3 giây. Catalog không sẵn sàng thì yêu cầu thất bại trước khi ghi. Tên món và giá tại thời điểm đặt được lưu lần lượt trong order_items.item_name và price_at_order, không JOIN qua database khi đọc lịch sử hoặc tính báo cáo. Dòng món trong API trả về itemName thay cho item.name. Sau khi đổi tên món, báo cáo lấy tên từ dòng có mã đơn lớn nhất trong nhóm.
- Khi nâng cấp cơ sở dữ liệu Ordering hiện có, sao lưu trước, dừng ứng dụng Ordering và áp dụng migrations/012-order-item-name.sql sau các migration trước đó, rồi triển khai backend và frontend tương thích. Migration chuyển tên từ item_snapshot sang item_name, giữ nguyên các dòng đơn, mã món và giá, sau đó xóa cột JSONB; các thuộc tính khác chỉ có trong snapshot (như isRemain) không được lưu lại. Nếu tên cũ thiếu, không phải chuỗi hoặc xung đột với item_name đã có, migration hoàn tác và báo lỗi để kiểm tra dữ liệu.
- Catalog phát trực tiếp thông báo tình trạng món qua Socket.IO sau khi giao dịch hoàn tất. Hai giao diện tải lại thực đơn qua REST khi nhận thông báo hoặc kết nối lại. Ordering kiểm tra món qua API nội bộ dùng X-Internal-Key khi lập đơn.
- Payment phát kết quả thanh toán qua RabbitMQ. Ordering kiểm tra giữ chỗ và áp dụng kết quả trong giao dịch cục bộ.

## Kiểm thử

Dùng Node.js 24. Trên máy mới chạy npm run setup ở gốc. Build bằng npm run build để Nest CLI sinh metadata Swagger. npm test chạy Jest.

Xem [hướng dẫn kiểm thử tích hợp](MESSAGING.md#kiem-thu) để khởi tạo PostgreSQL và RabbitMQ riêng trước khi chạy npm run smoke hoặc npm run test:events.

## Trước khi chuyển hệ thống thật

Cần quy trình nhập dữ liệu có kiểm tra ID, sequence, tổng tiền và snapshot dòng món lịch sử. Bổ sung tài khoản PostgreSQL ít quyền cho ứng dụng, TLS, quản lý khóa, cơ chế giao thông điệp bền vững, giám sát và kiểm thử lỗi callback. Chưa đánh giá nhiều replica Socket.IO, tải đồng thời hoặc chuyển đổi dữ liệu thật. Cần kiểm thử gateway và các tích hợp ngoài với cấu hình triển khai thực tế.
