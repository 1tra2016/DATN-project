# Knowledge Transfer Document — Đồ án tốt nghiệp

**Mốc bàn giao: 15/12/2026 \| Phiên bản 1.0 \| Ngôn ngữ: tiếng Việt**

## 1. Bối cảnh, mục tiêu và phạm vi

- Tên đề tài: **PHÂN TÍCH, THIẾT KẾ VÀ XÂY DỰNG HỆ THỐNG QUẢN LÝ VÒNG ĐỜI ĐƠN HÀNG CHO NHÀ HÀNG SỬ DỤNG KIẾN TRÚC MICROSERVICES**.
- Sinh viên: Dương Văn Trà — MSSV 22010087. Báo cáo tiến độ đã hoàn thành và đã nộp giảng viên hướng dẫn (sinh viên xác nhận ngày bàn giao). Giai đoạn tiếp theo: hoàn thiện sản phẩm và viết báo cáo tốt nghiệp chính thức. Mốc cam kết gửi bản báo cáo trước 22/12/2026; hạn gia hạn được nêu là 02/01/2027, cần đối chiếu lịch chính thức vì từng có cách ghi ngày không nhất quán.
- Mục tiêu: số hóa vòng đời đơn hàng tại nhà hàng, từ quét QR, xem thực đơn, đặt món, tiếp nhận, chế biến, phục vụ đến thanh toán hoặc hủy; đồng bộ thông tin giữa khách hàng và nhân viên; nghiên cứu phân rã hệ thống theo miền nghiệp vụ và đánh giá thực nghiệm trước/sau chuyển đổi kiến trúc.
- Phạm vi: phục vụ tại bàn, quản lý danh mục/món ăn/bàn/nhân viên, đơn hàng, thanh toán tiền mặt và trực tuyến, lịch sử, báo cáo doanh thu, giao tiếp thời gian thực. Không tự mở rộng sang đặt bàn trước, giao hàng, kho nguyên liệu, kế toán, đa chi nhánh hoặc chương trình khách hàng thân thiết.
- Hai ứng dụng web: khách hàng trên điện thoại (web user mobile) và quản trị nhà hàng (web admin), gồm phân hệ quản trị, bếp, thu ngân. Khách hàng không cần tài khoản; OWNER và STAFF là hai role hiện biết, bếp/thu ngân là phân hệ nghiệp vụ, không mặc định là hai role riêng.

## 2. Kiến trúc và công nghệ

**Hiện trạng tại mốc bàn giao:** client–server, backend modular monolith, chưa xác nhận đã chuyển đổi microservices. Backend NestJS/Node.js/TypeScript, PostgreSQL, TypeORM; các module nghiệp vụ Auth, Users, Categories, Items, Table, Orders, Payments, Reports và hỗ trợ Uploads, Mail, Realtime (tên chính xác theo source mới nhất). Web admin Next.js/React, web user mobile React SSR/Vite; xác minh lại framework/build hiện hành từ repo. REST API, Swagger/OpenAPI, JWT, RBAC, Auth.js/Passport, Socket.IO, SMTP, lưu trữ đối tượng S3/presigned URL, VNPay, Stripe. Có sử dụng Tailwind CSS; không suy diễn thêm công nghệ từ tên thư viện.

Triển khai trên Amazon EC2 Ubuntu, Docker Compose, Nginx reverse proxy, HTTPS, DuckDNS. EC2 và VPS trong báo cáo chỉ cùng môi trường máy chủ ảo, không phải hai máy riêng. Chủ dự án xác nhận đã truy cập từ điện thoại, thử đặt món và đồng bộ thời gian thực, thanh toán VNPay và Stripe thành công; chưa có bằng chứng xác định môi trường thanh toán thật hay sandbox. Không tuyên bố sẵn sàng vận hành thương mại.

Đường dẫn đã dùng khi trình diễn (kiểm tra lại trước khi công bố):

- Khách hàng: <https://datnrestaurant.duckdns.org/?tableId=0e375ec1-a74a-4619-abc5-08f9cb70caf6>
- Quản trị: <https://admin.datnrestaurant.duckdns.org>
- Backend: <https://api.datnrestaurant.duckdns.org> (các endpoint có tiền tố `/api`).

**Kiến trúc mục tiêu đã thống nhất ở mức thiết kế:** API gateway định tuyến/xác thực; Identity Service, Menu Service, Order & Table Service, Payment Service; Media Service, Mail Service, Realtime Service. Bốn miền nghiệp vụ chính sở hữu cơ sở dữ liệu riêng (database per service); không FK xuyên database. Giữ Order và Table cùng service để bảo toàn giao dịch cục bộ khi tạo đơn/đổi trạng thái/giải phóng bàn. Order & Table gọi Menu để xác thực dữ liệu món; Payment phối hợp với Order & Table. Message broker truyền sự kiện nghiệp vụ, Mail/Realtime tiêu thụ sự kiện; không chốt công nghệ broker, gateway hay cơ chế triển khai cụ thể nếu chưa có source. Media cấp presigned URL, client tải trực tiếp lên object storage; Payment tích hợp cổng thanh toán; Realtime giao tiếp Socket.IO. Reporting chưa được chốt thành service độc lập. Sự kiện đề xuất: OrderCreated, OrderStatusChanged, OrderCancelled, PaymentSucceeded, OrderPaid, TableStatusChanged, MenuItemAvailabilityChanged. Cần idempotency, xử lý lỗi, retry và nhất quán cuối cùng; không mô tả là đã triển khai.

## 3. Quyết định nghiệp vụ và dữ liệu

- QR gắn bàn: UUID nội bộ hoặc đường dẫn join bằng mini-UUID (`GET /api/tables/join/{miniUuid}`); xác minh bàn từ backend. Khách chọn món, số lượng, ghi chú; backend kiểm tra khả dụng và tính tổng tiền, lưu giá tại thời điểm đặt; tạo tracking code để theo dõi.
- Vòng đời: NEW → PREPARING → SERVED → PAID; NEW/PREPARING/SERVED có thể chuyển CANCEL theo nghiệp vụ, có lý do hủy. PAID và CANCEL là trạng thái kết thúc. Thu ngân tiếp nhận đơn; bếp xử lý và đánh dấu đã phục vụ, có thể gửi yêu cầu hủy để thu ngân xử lý.
- Chỉ đơn SERVED đủ điều kiện thanh toán; hỗ trợ thanh toán từng đơn, nhiều đơn, theo bàn đối với các đơn đủ điều kiện. Chỉ xác nhận PAID khi thanh toán thành công; đơn hủy không tính doanh thu. Thanh toán Stripe đang chờ có cơ chế khóa, thời hạn session 30 phút theo mô tả trước đó; cần đối chiếu source về hết hạn/giải phóng khóa và các phương thức khác.
- Bàn mở có đơn NEW/PREPARING/SERVED → OCCUPIED; không còn đơn hoạt động → AVAILABLE. CLOSED là trạng thái riêng. Không suy luận trạng thái bàn từ một trang đơn hàng. Tạo đơn và cập nhật bàn phải đảm bảo nhất quán; giải phóng bàn chỉ khi không còn đơn hoạt động.
- Mô hình dữ liệu nền: users, refresh_tokens, reset_password_tokens, categories, items, tables, orders, order_items. orders liên kết tables; order_items lưu quantity, price_at_order, note; item xóa mềm để giữ lịch sử. ERD cũ không phải schema thanh toán mới nhất. Mô hình mục tiêu tách Payment DB; cần thiết kế quan hệ giao dịch–nhiều đơn, đối soát, khóa và idempotency trước khi chốt ERD chính thức.
- Realtime hiện biết: namespace `/orders`, `join-order-tracking`, room `order:track:{trackingCode}`, `order:new`, `order:status-changed`, `table:status-changed`, `menu:item-availability-changed`. REST đồng bộ lại sau reconnect là hướng cần xác minh. Phân quyền room staff/guest cần kiểm tra, không mặc định đã an toàn.

## 4. Kết quả đã thực hiện và kiểm thử

Đã hoàn thành báo cáo tiến độ; sản phẩm modular monolith có các luồng nghiệp vụ chính và đã triển khai EC2 theo xác nhận của sinh viên. Phân hệ quản trị có quản lý danh mục, món, bàn/QR, nhân viên, lịch sử và dashboard; bếp/thu ngân xử lý vòng đời đơn, yêu cầu hủy và thanh toán. Cần kiểm chứng từng chức năng trước khi gắn nhãn hoàn thành.

Kiểm thử ngày 08/12/2026: backend Jest 8/8 suites, 98/98 tests pass; backend và web admin build thành công; web user mobile typecheck thành công; Vitest mobile 7/9 files pass, 19 tests pass, 7 fail, 4 skipped. Đây là kết quả lịch sử, không suy diễn thành kết quả hiện tại. Kiểm tra lại lỗi navigation/registry mobile và chạy lại sau thay đổi.

### Kết quả k6 baseline modular monolith đã thống nhất

| Kịch bản        | HTTP requests EC2 | Avg (ms) | p95 (ms) | HTTP error | Checks pass |
|-----------------|------------------:|---------:|---------:|-----------:|------------:|
| Smoke           |               120 |     5.24 |    15.06 |      0.00% |     100.00% |
| Menu Load       |            38,715 |    61.30 |    94.36 |      0.00% |      99.99% |
| Order Load      |            61,420 |   150.91 |   243.90 |      0.00% |     100.00% |
| Order Lifecycle |             6,053 |     9.64 |    17.32 |      0.00% |     100.00% |
| Mixed Workload  |            57,512 |   259.97 |   398.29 |      0.00% |     100.00% |

Tổng 163.820 HTTP requests, không phải số đơn. Ngưỡng error \<1%, p95 \<500 ms, checks \>99%; cả năm đạt theo số liệu báo cáo. Order Load và Mixed Workload đã chạy lại qua HTTPS; không khẳng định ba bài còn lại cũng qua HTTPS. HTML Order Load đang lưu trong cuộc trò chuyện vẫn là bản localhost cũ (72.654; 127,54; 210,51), phải lấy bản HTTPS mới từ repo/backup để làm minh chứng. Mixed cũ 85.421; 175,12; 373,32 đã được thay thế. Biểu đồ tổng hợp cũ cần tái tạo. Các bài kiểm thử không đo trực tiếp độ trễ WebSocket, UI hoặc cổng thanh toán thật.

Mixed: 50 VUs/5 phút, tỷ lệ nhánh 60% menu, 20% bàn, 15% tạo đơn, 5% tạo và thanh toán tiền mặt (tỷ lệ iteration mô phỏng, không phải tỷ lệ HTTP request hay dữ liệu thực tế). Menu 20 VUs/2 phút; Order Load tăng từ 10 lên 50 VUs. Lifecycle kiểm tra tạo → chuẩn bị → phục vụ → thanh toán → theo dõi. README mô tả endpoint và kịch bản chi tiết.

### Giám sát tài nguyên Mixed Workload

EC2 2 vCPU Intel Xeon Platinum 8259CL, RAM khoảng 1,86 GiB, swap 4 GiB; k6 chạy cùng máy với ứng dụng. Mốc 12/12/2026 00:28:09–00:33:10 (UTC+7), exit 0, commit `7f276e1f2126bc144847f7437b63f04bd53efbf0`. CPU non-idle trung bình trước/trong/sau tải 10,79%/95,51%/11,54%; thực thi trong tải 92,65% (loại iowait và steal); RAM sar trung bình 62,53%, cao nhất 64,79%, MemAvailable trung bình 345,14 MiB, thấp nhất 289,18 MiB. CPU gần bão hòa trong phạm vi thử, chưa xác định ngưỡng tải tối đa. Không kết luận RAM cạn hoặc microservices chắc chắn nhanh hơn. k6 chia sẻ tài nguyên, swap activity và CPU credits chưa đo; so sánh sau chuyển đổi cần kiểm soát các yếu tố này. Chỉ giám sát Mixed là lựa chọn phạm vi của báo cáo tiến độ.

## 5. Sự cố sau kiểm thử và trạng thái xử lý

Phân hệ thu ngân dùng `GET /orders?limit=100`, backend sắp xếp `created_at DESC` rồi phân trang; frontend lọc active và suy ra bàn trống từ tập dữ liệu thiếu. Phân hệ quản trị dùng `GET /tables` và `table.status`. Theo kết quả phân tích Codex do sinh viên cung cấp, đây là nguyên nhân lỗi hiển thị; SQL xác nhận database không sai trạng thái bàn. Các file liên quan: CashierPage, TablePanel.tsx, order.service.ts, order.repository.ts, TablesBoard.tsx. Số đơn NEW tồn đọng: 169.519, PAID: 12.964, SERVED: 1, CANCEL: 1 trước dọn dẹp.

Đã có bằng chứng COMMIT hủy 169.519 đơn NEW ngày 11/12/2026, giải phóng 5 bàn. Bàn 04 còn đơn SERVED ID 182385, mã ODQDMHYDMV, 29.000đ; đã hướng dẫn xử lý nhưng chưa có xác nhận thực hiện. Chưa xác nhận backup đã tạo hay bản sửa code đã triển khai. Dữ liệu PAID thử nghiệm vẫn có thể làm sai lệch doanh thu. Không tự xóa dữ liệu hoặc sửa production. Hướng tối thiểu: dùng table.status, không trình bày số tiền thiếu như tổng đầy đủ; hướng hoàn chỉnh: API tổng hợp số đơn active, số đơn đủ điều kiện thanh toán và giá trị theo bàn tại backend; phân trang độc lập danh sách chi tiết. Kiểm tra cả luồng thanh toán, không chỉ sửa nhãn. Có thể làm trong monolith; việc dời giải pháp hoàn chỉnh sang giai đoạn microservices là đề xuất về tiến độ, chưa xác nhận hoàn thành.

## 6. Dàn ý báo cáo tốt nghiệp chính thức (đề xuất, chưa khóa)

Khác với báo cáo tiến độ, báo cáo chính thức phải phản ánh sản phẩm cuối cùng và kết quả chuyển đổi thực tế. Trước tiên đối chiếu mẫu trường và góp ý giảng viên.

1.  **Tổng quan đề tài:** lý do, mục tiêu, đối tượng/phạm vi, phương pháp, kết quả kỳ vọng.
2.  **Cơ sở lý thuyết và công nghệ:** kiến trúc modular monolith/microservices, giao tiếp đồng bộ/bất đồng bộ, database per service, nhất quán dữ liệu, công nghệ có liên quan trực tiếp.
3.  **Phân tích yêu cầu và thiết kế:** nghiệp vụ, FR/NFR, use case, activity/sequence, ERD, kiến trúc logic và triển khai; phân biệt thiết kế mục tiêu và hiện trạng.
4.  **Xây dựng và triển khai hệ thống:** baseline monolith, lý do và quá trình phân rã, triển khai từng service, giao tiếp, dữ liệu, giao diện và luồng nghiệp vụ; chỉ ghi phần thực sự thực hiện.
5.  **Kiểm thử và đánh giá:** kiểm thử chức năng, hiệu năng baseline và phiên bản cuối, điều kiện so sánh, tài nguyên, lỗi phát hiện, hạn chế và nhận xét.
6.  **Kết luận và hướng phát triển:** kết quả đối chiếu mục tiêu, giới hạn, công việc tương lai. Có thể để kết luận ngoài chương tùy mẫu trường.

Báo cáo tiến độ trước đây: chương 1 tổng quan; chương 2 phân tích và thiết kế mục tiêu; chương 3 sản phẩm hiện tại; chương 4 đánh giá hiện trạng; chương 5 định hướng hoàn thiện và kế hoạch. Không bê nguyên bố cục này nếu không phù hợp báo cáo cuối.

## 7. Việc cần làm tiếp và quy tắc bàn giao

- Đọc bản báo cáo tiến độ thực tế đã nộp và phản hồi giảng viên (chưa có bản cuối trong phiên bàn giao). Chốt dàn ý, phạm vi, thời hạn và tiêu chí hoàn thành. Ưu tiên sản phẩm hoạt động được và báo cáo đúng bằng chứng.
- Cập nhật kiến trúc từ repo/commit mới nhất; chốt ERD, hợp đồng API/event, migration từng bước, kiểm thử tích hợp, lỗi thu ngân, tính toàn vẹn thanh toán và phân quyền. Không mặc định đã chọn broker hoặc triển khai microservices.
- So sánh baseline và phiên bản cuối cùng cùng workload, seed, tài nguyên, đường truy cập, cấu hình; ưu tiên load generator riêng, lặp ít nhất 3 lần nếu đủ thời gian. Ghi commit, ngày, VUs, thời lượng, kết quả và giới hạn. Không cần chạy lại baseline chỉ vì dọn dữ liệu; không gán số liệu cũ cho commit mới.
- Viết học thuật tiếng Việt, gọn, tập trung chức năng và cách vận hành; không giảng định nghĩa UML hay kể lại từng mũi tên. Không tự đặt tỷ lệ hoàn thành. Tên công nghệ viết đúng; dùng thuật ngữ trong Project Memory.md.
- Thứ tự ưu tiên nguồn: source code/commit và kết quả kiểm thử phù hợp phiên bản; xác nhận mới của sinh viên; báo cáo đã nộp; tài liệu thiết kế cũ; đề xuất AI. Nếu mâu thuẫn, nêu rõ và hỏi/kiểm tra, không âm thầm hợp nhất. Không đưa mật khẩu, token, API key, .env hoặc dữ liệu thanh toán nhạy cảm vào báo cáo.

**Tài liệu cần mang sang cuộc trò chuyện mới:** Project Memory.md, bản báo cáo tiến độ đã nộp, mẫu báo cáo trường, phản hồi giảng viên, `system-architecture-source-of-truth.md`, SRS, repo hoặc tài liệu khảo sát source mới nhất, README k6, HTML/log gốc (đặc biệt Order Load HTTPS), environment/timeline/cpu/ram/docker-stats/mixed-workload.log, sơ đồ draw.io và ảnh minh chứng. `CHương 4.md`, `Chuong_3_San_pham_hien_tai.docx`, `Phụ lục - Kết quả kiểm thử đã sử dụng.md` là tài liệu lịch sử, không đảm bảo trùng bản đã nộp. Không cần gửi nguyên hội thoại.

**Giới hạn bàn giao:** tổng hợp từ trao đổi đã thống nhất và các tài liệu hiện có; không phải kiểm toán source hoặc xác nhận hệ thống đang chạy ngày 15/12. Mọi thay đổi sau mốc bàn giao cần ghi vào Project Memory.md.
