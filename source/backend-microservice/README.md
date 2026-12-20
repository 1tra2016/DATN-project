# Backend nhà hàng – giai đoạn 1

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
| catalog | categories, items, customer/items, uploads | Danh mục, món, metadata ảnh và cấp URL tải lên S3. |
| ordering | tables, orders, customer/tables, payments, reports | Bàn, đơn, dòng món, yêu cầu hủy và giao dịch. Phát Socket.IO tại namespace /orders. |

Nginx chuyển tiếp qua một cổng ở 127.0.0.1, giữ URL, cookie và nội dung webhook. Đường dẫn nội bộ không nằm trong danh sách chuyển tiếp. Các mạng lưu trữ tách biệt. Mỗi backend chỉ kết nối mạng của database mình sở hữu. Gateway dùng bản OpenAPI lưu trong gateway/openapi.json để phục vụ Swagger UI chung.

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

Trước khi chạy npm start trên máy mới, sao chép .env.example của project thành .env và điền thông tin kết nối database riêng. Áp dụng migrations/001-schema.sql cho database trống. Các cổng 5433–5435 là ví dụ cho PostgreSQL cục bộ. Compose không công khai cổng database. Dùng hai khóa JWT riêng cho Identity. Catalog và Ordering cần cùng INTERNAL_KEY ngẫu nhiên dài ít nhất 32 ký tự. Nếu chạy ngoài Compose, cấu hình địa chỉ HTTP theo máy thực tế. Tệp .env ở gốc là cấu hình của Compose, không tự truyền vào npm start của từng project.

## Giao tiếp và lỗi

- Catalog và Ordering chuyển Bearer token đến GET /api/auth/profile. Identity kiểm tra JWT và trạng thái tài khoản. Mỗi dịch vụ áp dụng RolesGuard tại API của mình. Mất kết nối tới Identity làm yêu cầu được bảo vệ trả 503, còn API công khai vẫn hoạt động.
- Ordering gọi POST /api/internal/items một lần cho các mã món khác nhau trước khi ghi đơn. Khoảng chờ tối đa là 3 giây. Catalog không sẵn sàng thì yêu cầu thất bại trước khi ghi. Thông tin món được lưu vào order_items.item_snapshot dưới dạng JSONB để đọc lịch sử và tính báo cáo mà không JOIN qua database. Giá trị item trong chi tiết đơn phản ánh thời điểm đặt. Sau khi đổi tên món, báo cáo lấy tên từ dòng có mã đơn lớn nhất trong nhóm. POST tạo đơn giữ cấu trúc dòng món cũ.
- Catalog gửi thay đổi tình trạng món đến POST /api/internal/availability trên Ordering để phát qua Socket.IO. Hai API nội bộ yêu cầu X-Internal-Key. Hiện thông báo chỉ gửi một lần, có thể mất khi dịch vụ nhận dừng. Cần tải lại thực đơn sau khi kết nối lại.
- Thanh toán và báo cáo còn thuộc Ordering. Khi tách Payment cần di chuyển quyền sở hữu payment_transactions và bảng liên kết, thay quan hệ ORM bằng mã đơn, chống xử lý webhook trùng, lưu sự kiện cùng giao dịch bằng outbox và đối soát trạng thái chờ. Không cho Payment ghi trực tiếp bảng orders hoặc tables.

## Kiểm thử

Dùng Node.js 24. Trên máy mới chạy npm run setup ở gốc. Build bằng npm run build để Nest CLI sinh metadata Swagger. npm test chạy Jest.

npm run smoke dùng PostgreSQL thử nghiệm tại 127.0.0.1 cổng 55937, tài khoản ms_test có quyền tạo database và cài uuid-ossp. Có thể truyền PGPASSWORD. Dùng cụm riêng có thể bỏ sau kiểm thử. Mỗi lần chạy tạo ba database có hậu tố thời gian, áp dụng schema SQL, bật các API tại cổng 39101–39103 rồi dừng các tiến trình Node. Bài thử cố ý dừng Catalog nên log có lỗi 503. Kết quả được xác định bằng mã thoát. npm run contract đối chiếu ba tệp OpenAPI đã sinh với backend gốc và kiểm tra định tuyến. Chỉ bỏ qua giá trị ngày ví dụ thay đổi theo thời gian ở báo cáo tuần.

## Trước khi chuyển hệ thống thật

Cần quy trình nhập dữ liệu có kiểm tra ID, sequence, tổng tiền và snapshot dòng món lịch sử. Bổ sung tài khoản PostgreSQL ít quyền cho ứng dụng, TLS, quản lý khóa, cơ chế giao thông điệp bền vững, giám sát và kiểm thử lỗi callback. Chưa đánh giá nhiều replica Socket.IO, tải đồng thời hoặc chuyển đổi dữ liệu thật. Cần kiểm thử gateway và các tích hợp ngoài với cấu hình triển khai thực tế.
