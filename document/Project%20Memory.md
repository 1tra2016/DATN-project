# Project Memory — Đồ án tốt nghiệp

Phiên bản 1.0 \| Khởi tạo 15/12/2026 \| Chủ dự án: Dương Văn Trà (22010087)

Tài liệu sống do chủ dự án quản lý; không phải bộ nhớ tự động của ChatGPT. Đính kèm cùng Knowledge Transfer Document.md khi mở cuộc trò chuyện mới. Cập nhật sau mỗi quyết định quan trọng, ghi ngày, trạng thái, bằng chứng/commit; không ghi đè lịch sử khi thay đổi thiết kế.

## 1. Thông tin cố định

- Đề tài: PHÂN TÍCH, THIẾT KẾ VÀ XÂY DỰNG HỆ THỐNG QUẢN LÝ VÒNG ĐỜI ĐƠN HÀNG CHO NHÀ HÀNG SỬ DỤNG KIẾN TRÚC MICROSERVICES.
- Báo cáo tiến độ: đã nộp GVHD, xác nhận 15/12/2026. Giai đoạn tiếp theo: báo cáo tốt nghiệp chính thức và hoàn thiện hệ thống. Cam kết gửi báo cáo trước 22/12/2026; hạn 02/01/2027 cần đối chiếu lịch chính thức.
- Phạm vi: đặt món tại bàn bằng QR, xử lý đơn, thanh toán, quản trị nhà hàng. Khách không cần tài khoản; OWNER/STAFF; bếp/thu ngân là phân hệ, không tự thêm role.

## 2. Nhật ký quyết định thiết kế

| ID  | Quyết định                                                                                                         | Trạng thái tại 15/12/2026                             |
|-----|--------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------|
| D01 | Baseline client–server, modular monolith NestJS/PostgreSQL/TypeORM                                                 | Đã triển khai theo trao đổi                           |
| D02 | Hai web: web admin Next.js/React và web user mobile React SSR/Vite                                                 | Đã triển khai; kiểm tra repo mới                      |
| D03 | Microservices mục tiêu: Identity, Menu, Order & Table, Payment, Media, Mail, Realtime; API gateway, message broker | Thiết kế; chưa xác nhận triển khai                    |
| D04 | Giữ Order và Table cùng service, giao dịch cục bộ; database per service cho miền nghiệp vụ, không FK xuyên DB      | Đã thống nhất thiết kế                                |
| D05 | Không chốt công nghệ broker/gateway, không mặc định có Reporting Service riêng                                     | Chờ quyết định                                        |
| D06 | NEW → PREPARING → SERVED → PAID; CANCEL từ trạng thái chưa thanh toán, có lý do                                    | Quy tắc nghiệp vụ                                     |
| D07 | Bàn mở có active orders → OCCUPIED, không còn → AVAILABLE; CLOSED riêng                                            | Quy tắc nghiệp vụ                                     |
| D08 | Backend tính tiền, snapshot giá, tracking code; QR UUID/mini-UUID                                                  | Đã mô tả hiện trạng                                   |
| D09 | Chỉ SERVED đủ điều kiện thanh toán; từng đơn/nhiều đơn/theo bàn; CASH/VNPay/Stripe                                 | Đã triển khai theo trao đổi; kiểm tra trường hợp biên |
| D10 | Tách Payment DB, idempotency và đối soát; ERD phải hỗ trợ nhiều đơn/giao dịch                                      | Định hướng; cần chốt schema                           |
| D11 | REST API + Socket.IO; đồng bộ lại sau reconnect, phân quyền room                                                   | Realtime đã thử; reconnect và quyền cần xác minh      |
| D12 | EC2 Ubuntu + Docker Compose + Nginx + HTTPS; EC2/VPS cùng môi trường                                               | Chủ dự án xác nhận                                    |
| D13 | Baseline k6 lưu theo commit; Order Load/Mixed lấy lần HTTPS mới                                                    | Đã thống nhất số liệu                                 |
| D14 | Thu ngân dùng trạng thái bàn từ backend; API tổng hợp theo bàn độc lập phân trang                                  | Đề xuất sửa; chưa xác nhận thực hiện                  |
| D15 | Giữ dữ liệu kiểm thử tách biệt dữ liệu demo, sao lưu trước dọn dẹp                                                 | Quy tắc vận hành                                      |

## 3. Quy ước thuật ngữ và cách viết

- Dùng chữ thường trong câu: web admin, web user mobile, backend, frontend, client–server, modular monolith, microservices, dependency injection, database per service, message broker, API gateway, phân hệ quản trị/bếp/thu ngân, chương 2. Dùng “giao tiếp thời gian thực”, “vòng đời đơn hàng”, “đơn hàng đang hoạt động”.
- Viết đúng React, Next.js, NestJS, Node.js, TypeScript, PostgreSQL, TypeORM, Vite, Tailwind CSS, Socket.IO, Auth.js, Swagger, OpenAPI, VNPay, Stripe, Amazon EC2, Docker, Nginx, k6. REST API, JWT, RBAC, HTTP, JSON, UUID, ERD, SMTP, QR; enum NEW, PREPARING, SERVED, PAID, CANCEL, AVAILABLE, OCCUPIED, CLOSED. Tên service là định danh có thể viết hoa.
- Trạng thái công việc: Hoàn thành = đã thực hiện và kiểm chứng; Đã triển khai = có chức năng nhưng chưa kiểm chứng đầy đủ; Đang thực hiện; Chưa thực hiện; Cần xác minh. Tách bằng chứng source, xác nhận chủ dự án, định hướng và chưa xác minh.
- Văn phong học thuật, ngắn gọn, tập trung nghiệp vụ và cách hoạt động. Không lặp sơ đồ, không định nghĩa UML chung chung, không tự thêm phạm vi, không dùng phần trăm hoàn thành vô căn cứ. Không biến đề xuất thành kết quả.

## 4. Số liệu chuẩn để tái sử dụng

Đơn vị thời gian ms. Cột requests là HTTP requests, không phải số đơn. Dấu chấm là dấu thập phân trong bảng máy đọc.

| Scenario      | PC requests | PC avg | PC p95 | EC2 requests | EC2 avg | EC2 p95 |
|---------------|------------:|-------:|-------:|-------------:|--------:|--------:|
| Smoke         |         120 |   2.31 |   3.91 |          120 |    5.24 |   15.06 |
| Menu          |      208369 |  11.37 |  15.67 |        38715 |   61.30 |   94.36 |
| Order         |      139130 |  66.71 | 121.44 |        61420 |  150.91 |  243.90 |
| Lifecycle     |        2098 |  28.57 | 110.57 |         6053 |    9.64 |   17.32 |
| Mixed         |      128914 | 116.22 | 264.18 |        57512 |  259.97 |  398.29 |
| Tổng requests |      478631 |      — |      — |       163820 |       — |       — |

PC và EC2 đều HTTP error 0.00%, checks 100% ngoại trừ Menu EC2 99.99%. Ngưỡng \<1%, p95 \<500 ms, checks \>99%. PC là số liệu lịch sử đã thống nhất, cần giữ file gốc. Order EC2 HTTPS thay thế bản localhost 72654/127.54/210.51; Mixed HTTPS thay thế 85421/175.12/373.32. HTML Order Load đính kèm cũ chưa cập nhật; các biểu đồ `k6_vps_*`, `k6_p95_comparison.png`, `ve_bieu_do_k6.py` cũ không dùng nguyên trạng. Không quy toàn bộ chênh lệch cho HTTPS vì điều kiện chạy khác nhau.

Mixed monitoring: 50 VUs, 5 phút; 60/20/15/5% nhánh menu/bàn/tạo đơn/tạo và thanh toán. 12/12/2026 00:28:09–00:33:10 UTC+7, 57512 requests (~191/s), 50285 iterations hoàn thành, exit 0. Commit 7f276e1f2126bc144847f7437b63f04bd53efbf0. EC2 2 vCPU, RAM ~1.86 GiB, swap 4 GiB; CPU non-idle trước/trong/sau 10.79/95.51/11.54%, execution trong tải 92.65%, iowait 0.67%, steal 2.19%; RAM sar avg 62.53%, max 64.79%, MemAvailable avg 345.14 MiB, min 289.18 MiB. CPU gần bão hòa, chưa xác định giới hạn tải. k6 cùng host, không đo swap activity/CPU credits. Không suy ra microservices nhanh hơn khi chưa thử.

Unit test lịch sử 08/12: backend Jest 8/8 suites, 98/98 tests pass; backend/admin build và mobile typecheck pass; mobile Vitest 7/9 files pass, 19 pass, 7 fail, 4 skipped. Cần chạy lại trên commit cuối.

## 5. Danh sách vấn đề mở

| ID  | Vấn đề                                                                            | Việc tiếp theo                                                                                                                                                                   |
|-----|-----------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| I01 | Thu ngân chỉ lấy 100 đơn mới nhất rồi suy ra trạng thái bàn; SQL xác nhận DB đúng | Dùng table.status, backend aggregate, phân trang theo bàn/trạng thái, kiểm thử tổng tiền và thanh toán với \>100 đơn                                                             |
| I02 | Dữ liệu k6 tồn đọng                                                               | Đã COMMIT hủy 169519 NEW và giải phóng 5 bàn; đơn SERVED 182385 (Bàn 04, 29000đ) chưa xác nhận hủy; kiểm tra payment trước xử lý; PAID thử nghiệm chưa dọn; backup chưa xác nhận |
| I03 | Chuyển đổi microservices                                                          | Chốt roadmap, service boundaries, API/event, DB migration, consistency, retry/idempotency, triển khai và kiểm thử                                                                |
| I04 | Schema thanh toán và multi-order                                                  | Đọc source mới, đối chiếu ERD, xác minh khóa Stripe/hết hạn, webhook/IPN, chống trùng, phân quyền                                                                                |
| I05 | Bảo mật và chất lượng                                                             | Kiểm tra JWT/RBAC, OWNER guard, TypeORM synchronize, chữ ký VNPay, quyền Socket.IO, secret; đây là điểm từng nêu trong khảo sát cũ, không khẳng định còn lỗi                     |
| I06 | Mobile tests                                                                      | Xác minh navigation/registry và chạy lại test                                                                                                                                    |
| I07 | Đánh giá trước/sau                                                                | Cùng seed/workload/đường truy cập/tài nguyên, load generator riêng nếu có, lặp ≥3 nếu đủ thời gian, lưu commit và log                                                            |
| I08 | Báo cáo chính thức                                                                | Lấy bản đã nộp, mẫu trường, phản hồi GVHD, chốt dàn ý và thời hạn                                                                                                                |

## 6. Nguồn và cách cập nhật

Nguồn kỹ thuật: repo hiện hành (ưu tiên cao nhất), `system-architecture-source-of-truth.md` phiên bản 1.0 (cũ), SRS docx/srs.md, `websocket.md`, README k6, log và báo cáo kiểm thử, sơ đồ và báo cáo tiến độ đã nộp. Tài liệu cũ từng ghi chưa triển khai VPS/Stripe/VNPay lỗi; không dùng làm kết luận hiện tại khi đã có xác nhận mới. Không lưu thông tin đăng nhập hoặc bí mật.

Mẫu ghi thêm sau mỗi thay đổi:

``` text
Ngày:
ID quyết định/vấn đề:
Trạng thái cũ → mới:
Quyết định và lý do:
Phạm vi ảnh hưởng (source, ERD, API, chương báo cáo):
Bằng chứng (commit, test, file, xác nhận GVHD/chủ dự án):
Việc còn lại:
```

Không tự động đánh dấu hoàn thành khi chỉ có đề xuất. Nếu AI mới thấy mâu thuẫn, yêu cầu kiểm tra source hoặc hỏi chủ dự án trước khi cập nhật. Tài liệu này không tự đồng bộ giữa các cuộc trò chuyện; chủ dự án cần lưu phiên bản mới.

### Cập nhật ngày 21/12/2026 – Kiến trúc microservices giai đoạn 1

- Hệ thống đã được chuyển đổi bước đầu từ modular monolith sang kiến trúc gồm ba microservice: Identity Service, Catalog Service và Ordering Service.
- Mỗi service có cơ sở dữ liệu riêng. Không thực hiện JOIN hoặc sử dụng khóa ngoại trực tiếp giữa các cơ sở dữ liệu của các service.
- Hệ thống sử dụng API gateway để tiếp nhận và định tuyến yêu cầu từ frontend.
- Giao tiếp liên dịch vụ hiện tại chủ yếu sử dụng HTTP đồng bộ.
- Catalog Service gửi thông báo thay đổi tình trạng món đến Ordering Service bằng cơ chế fire-and-forget HTTP.
- Nghiệp vụ thanh toán, quản lý bàn, realtime và báo cáo hiện thuộc Ordering Service.
- Chức năng gửi email thuộc Identity Service; chức năng quản lý hình ảnh thuộc Catalog Service.
- Chưa triển khai message broker, transactional outbox, circuit breaker, distributed tracing và Saga liên dịch vụ.
- Tạm thời giữ Payment trong Ordering Service, dự kiến tách ở giai đoạn tiếp theo.
- Kiến trúc gồm bảy service trước đây được xem là phương án thiết kế mục tiêu, không phải kiến trúc hiện tại hoặc phạm vi triển khai bắt buộc.

Căn cứ: thông tin tác giả cung cấp và bản khảo sát mã nguồn backend-microservice ngày 21/12/2026.

Cần xác minh thêm: commit tương ứng, kết quả build, kiểm thử chức năng, trạng thái triển khai trên VPS và kết quả kiểm thử hiệu năng của phiên bản microservices.