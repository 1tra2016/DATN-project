# Đối chiếu chương 3 với mã nguồn

Bản Word dùng chín hình trong thư mục này. Mỗi hình có tệp .puml để chỉnh sửa, .svg để phóng to và .png để chèn vào Word. Để vẽ lại, mở tệp .puml trong trình biên tập PlantUML hoặc chạy `java -jar plantuml.jar -charset UTF-8 -tsvg "Hinh-3-6.puml"` trong thư mục chứa hình. Đổi -tsvg thành -tpng để lấy ảnh PNG. Bản hiện tại tạo bằng PlantUML 1.2025.4.

## Quy ước

Menu Service giữ nguyên tên theo yêu cầu của tác giả và ứng với catalog-service. Order & Table Service là ordering-service, gọi ngắn là Ordering. Trong bảng dưới, I, M, O, P chỉ các thư mục identity-service, catalog-service, ordering-service, payment-service dưới source/backend-microservice. Mọi tên tệp .ts trong cột nghiệp vụ được tìm dưới src/modules của dịch vụ trừ khi có ghi đường dẫn khác.

| Hình | Mục đích và điểm cần lưu ý | Căn cứ |
|---|---|---|
| 3.1 | Xác định bàn, xác minh món và tạo đơn. Rút gọn nhánh lỗi khi một dịch vụ tạm ngừng. | O/tables/table.service.ts, O/orders/catalog.client.ts và orders.service.ts, source/frontend/user-mobile-web/app/routes/_index.tsx |
| 3.2 | Tác nhân là người sử dụng. Chủ và nhân viên cùng thao tác đơn, các chức năng quản trị có kiểm tra vai trò. | O/orders/orders.controller.ts, O/tables/table.controller.ts, O/reports/reports.controller.ts, M/items/item-admin.controller.ts, I/users/users.controller.ts |
| 3.3 | Hai cách tham gia bàn. Kiểm tra bàn và giá món ở máy chủ khi gửi đơn. | O/tables/table.service.ts, O/orders/orders.service.ts, ứng dụng khách app/lib/customer-api.ts |
| 3.4 | Người thu ngân là người đảm nhiệm công việc tại quầy. Không có vai trò CASHIER riêng trong cơ chế phân quyền của backend. | P/payments/payments.controller.ts, P/payments/payments.service.ts, ứng dụng quản trị src/components/features/cashier/cashier_order/PaymentPanel.tsx |
| 3.5 | Sơ đồ trạng thái cho quy trình giao diện. Không áp điều kiện SERVED cho mọi API. Luồng thu thủ công có điều kiện rộng hơn. | O/orders/orders.service.ts, STATE_TRANSITIONS, reserve, applyPayment, cancelOrderDirectly, freeTableIfAllPaid. Ứng dụng quản trị KitchenBoard.tsx, CashierBoard.tsx và TableDetail.tsx |
| 3.6 | Một giao dịch trực tuyến đã qua bước giữ chỗ. Trình bày theo dịch vụ, lược bỏ gateway và chi tiết SDK. Stripe tạo phiên còn VNPay tạo URL. Thông điệp đối soát có hàng đợi riêng. | P/payments/payments.service.ts, begin, settle, applyReceipt, reconcile. P/src/messaging/outbox.publisher.ts, O/src/messaging/payment.consumer.ts |
| 3.7 | Bốn dịch vụ sở hữu bốn cơ sở dữ liệu. Thư, ảnh, báo cáo và Socket.IO là chức năng bên trong dịch vụ. Sơ đồ tập trung vào luồng chính, lược bỏ hệ thống bên ngoài. | compose.yaml, gateway/default.conf, các src/app.module.ts và src/profile.guard.ts của backend mới |
| 3.8 | Phân bố 22 bảng theo miền, gồm cả bảng kỹ thuật. Cơ sở dữ liệu phụ của web khách ở cấu hình Compose cũ nằm ngoài phạm vi hình. | migrations/*.sql trong I, M, O, P |
| 3.9 | Chi tiết quan hệ thanh toán. Đường liền là khóa ngoại, đường đứt là tham chiếu logic. Một giao dịch có thể có nhiều đơn, một đơn chỉ có tối đa một giữ chỗ tại một thời điểm. | O/migrations/003-reservations.sql, P/migrations/001-schema.sql, 002-refunds.sql và 003-late-payments.sql |

## Các điểm đã sửa ngoài hình

- Mục 3.2 và 3.3 phân biệt việc phân công giữa bếp và thu ngân với quyền mà API thực sự kiểm tra. Đối chiếu thêm O/reports/repositories/report.repository.ts về doanh thu theo đơn PAID.
- Mục 3.4 phân biệt hủy trực tiếp với yêu cầu chờ duyệt, điều kiện giải phóng bàn và trường hợp thu muộn. CASH và TRANSFER được API thu thủ công nhận. Màn hình chọn phương thức được khảo sát hiển thị tiền mặt và các nhà cung cấp trực tuyến khả dụng.
- Mục 3.5 tách mô tả ban đầu ở source/backend/src/app.module.ts khỏi kiến trúc hiện hành. Bảng 3.2 chỉ còn bốn dịch vụ. Không suy ra kiến trúc triển khai từ docker-compose.yml ở thư mục gốc.
- Mục 3.6 phân biệt payment_attempts là nhật ký khởi tạo tạm, payment_transactions lưu từng lần thu. Đối chiếu bảng và khóa bằng migration.
- Mục 3.7 phân biệt xác thực người dùng, khóa nội bộ và HMAC sự kiện thanh toán. Phòng Socket.IO theo mã theo dõi đơn. Đối soát là ghi nhận kết quả hoàn tiền thủ công. Truy vết qua Outbox đối chiếu với src/tracing.ts, src/messaging/trace.ts và migrations/004-tracing.sql của các dịch vụ có Outbox.
- Đây là kết quả đọc mã và kiểm tra bản trình bày. Không sửa ứng dụng, không chạy lại kiểm thử tải và không xác nhận hạ tầng triển khai mới.
