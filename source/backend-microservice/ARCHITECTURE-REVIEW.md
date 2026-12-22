# Đánh giá kiến trúc backend-microservice

Ngày khảo sát 21/12/2026 · Phạm vi mã nguồn trong source/backend-microservice

## 1. Kết luận

Hệ thống đã triển khai bốn microservice theo nghiệp vụ, dùng REST cho quyết định cần phản hồi ngay và RabbitMQ cho việc truyền thay đổi giữa các miền. Bằng chứng thuyết phục nhất là Payment có thể ghi nhận kết quả của giao dịch đã khởi tạo khi Ordering đang dừng. Khi Ordering phục hồi, sự kiện được dùng để cập nhật đơn và bàn trong một giao dịch cục bộ.

Mức phù hợp cho đồ án tốt nghiệp khá cao. Mức sẵn sàng vận hành còn hạn chế ở các tình huống gián đoạn, phân quyền realtime, khả năng quan sát và triển khai nhiều bản sao. Việc tăng số service hoặc số hàng đợi không tự giải quyết các hạn chế này.

| Tiêu chí | Mức hiện tại | Căn cứ và giới hạn |
|---|---|---|
| Ranh giới nghiệp vụ | Tốt | Bốn project NestJS, entry point, bộ phụ thuộc và Dockerfile riêng. Ordering giữ đơn và báo cáo, Payment giữ giao dịch. |
| Quyền sở hữu dữ liệu | Tốt theo thiết kế | Compose tách DB, tài khoản, volume và mạng lưu trữ. Local dùng bốn database cùng cụm PostgreSQL. Chưa kiểm chứng quyền trên máy đang chạy hay đối chiếu dữ liệu cũ. |
| Triển khai độc lập | Có nền tảng | Từng project build riêng. Chưa có bằng chứng về triển khai lệch phiên bản, cập nhật không gián đoạn hoặc rollback riêng từng service. |
| Giao tiếp bất đồng bộ | Tốt | Hai nguồn phát, ba loại sự kiện, hai queue chính. Ordering là bên tiêu thụ duy nhất. Kết quả thanh toán và trạng thái món có độ trễ. |
| Khả năng tự chủ khi lỗi | Một phần | Outbox, ACK, retry, DLQ và đối soát đã có. Tạo thanh toán mới cần Ordering. Luồng tiền mặt chờ REST và các API bảo vệ phụ thuộc Identity. |
| Hợp đồng | Khá | Đối chiếu OpenAPI, DTO và nội dung tệp contract. Chưa có kiểm thử producer v2 với consumer v1. |
| Phân quyền realtime | Cần ưu tiên | Gateway Socket.IO và hàm phát toàn namespace chưa thể hiện ranh giới nhân viên và khách. |
| Quan sát và mở rộng | Cần bổ sung | Healthcheck HTTP dựa vào Swagger. Thiếu số liệu về độ trễ hội tụ, tương quan liên dịch vụ, thử nghiệm nhiều replica và dự phòng broker. |

Các mức trên là nhận định kỹ thuật dựa trên bằng chứng, không phải thang điểm chuẩn hóa hay tỷ lệ hoàn thành.

## 2. Kiến trúc thực tế

~~~mermaid
flowchart TB
  F[Frontend] --> G[Gateway]
  G --> I[Identity]
  G --> C[Catalog]
  G --> O[Ordering]
  G --> P[Payment]
  C -->|profile| I
  O -->|profile| I
  P -->|profile| I
  O -->|giá và trạng thái món| C
  O -->|PATCH PAID cũ| P
  P -->|reserve, result, abandon| O
  C -.->|tình trạng món| R[RabbitMQ]
  P -.->|kết quả thanh toán| R
  R -.->|hai queue| O
  O -->|Socket.IO qua gateway| F
  I --> ID[(Identity DB)]
  C --> CD[(Catalog DB)]
  O --> OD[(Ordering DB)]
  P --> PD[(Payment DB)]
~~~

Mũi tên nét đứt thể hiện giao tiếp qua broker. Socket.IO là kênh đẩy đến client. Việc dùng async/await trong NestJS không thay đổi quan hệ chờ phản hồi giữa các dịch vụ.

| Bên gọi → bên nhận | Hình thức | Điều xảy ra khi bên nhận dừng |
|---|---|---|
| Catalog, Ordering, Payment → Identity | GET /api/auth/profile cho API được bảo vệ, timeout 3 giây | Yêu cầu cần xác thực có thể nhận 503. Các endpoint public đi theo cơ chế riêng. |
| Ordering → Catalog | POST /api/internal/items theo lô | Tạo đơn thất bại trước khi ghi. Lịch sử đọc snapshot món đã lưu. |
| Payment → Ordering | POST /api/internal/checkout/reserve | Không tạo giao dịch mới khi chưa kiểm tra được tập đơn và số tiền. |
| Payment → Ordering | POST /api/internal/checkout/result và abandon | Phục vụ truy vấn kết quả, đối soát và giải phóng giữ chỗ. Khi Ordering dừng, kết quả có thể chưa hiển thị. |
| Ordering → Payment | PATCH trạng thái PAID cũ gọi /api/payments/checkout-orders | Có vòng phụ thuộc REST hai chiều. Từng request có điểm dừng vì reserve không gọi lại checkout. |
| Catalog → Ordering | catalog.item.availability.changed.v1 | Có thể cập nhật món khi broker hoặc Ordering dừng. Outbox hoặc queue lưu công việc chờ. |
| Payment → Ordering | payment.payment.succeeded.v1 và payment.payment.failed.v1 | Giao dịch đã khởi tạo có thể nhận kết quả khi Ordering dừng. Khi phục hồi, Ordering đối chiếu và cập nhật đơn hoặc nhả giữ chỗ. |
| Ordering → trình duyệt | Socket.IO namespace /orders | Client có thể bỏ lỡ thông báo khi mất kết nối. Cần tải lại trạng thái chuẩn khi kết nối lại. |

Nguồn đối chiếu gồm [gateway](gateway/default.conf), [Compose](compose.yaml), [client Catalog](ordering-service/src/modules/orders/catalog.client.ts), [Ordering](ordering-service/src/modules/orders/orders.service.ts), [Payment](payment-service/src/modules/payments/payments.service.ts) và [API giữ đơn](ordering-service/src/modules/orders/reservation.controller.ts).

## 3. Ví dụ giải thích trước hội đồng

~~~mermaid
sequenceDiagram
  participant F as Thu ngân
  participant P as Payment
  participant O as Ordering
  participant B as RabbitMQ
  participant V as Cổng thanh toán
  F->>P: Chọn các đơn cùng bàn
  P->>O: reserve theo paymentId
  O->>O: Khóa đơn, kiểm tra yêu cầu hủy và tổng tiền
  O-->>P: Danh sách đơn và số tiền chuẩn
  P->>P: Lưu giao dịch PENDING
  P-->>F: URL thanh toán
  V->>P: IPN hoặc webhook
  P->>P: Xác minh và ghi kết quả cùng outbox
  P-->>V: Trả kết quả tiếp nhận
  P--)B: Worker gửi sự kiện và chờ confirm
  Note over O,B: Ordering có thể đang dừng
  B--)O: Giao sự kiện khi consumer sẵn sàng
  O->>O: Chống trùng, đối chiếu giữ chỗ, cập nhật đơn và bàn
  O-->>F: Cập nhật qua Socket.IO
  O-->>B: ACK sau khi xử lý thành công
~~~

**Ranh giới nhất quán.** Payment SUCCESS và Ordering chưa PAID có thể cùng tồn tại. Chỉ gọi đây là nhất quán cuối cùng nếu có đường phục hồi và có thể phát hiện trường hợp không hội tụ. Giao dịch đặt chỗ và giao dịch Payment diễn ra riêng. Không có transaction chung cho hai DB, broker và Socket.IO.

**Ba lớp chống trùng.** Khóa dòng và khóa chính order_id của checkout_reservations ngăn hai lần giữ cùng đơn. payment_webhook_events cùng khóa giao dịch xử lý thông báo lặp của nhà cung cấp. processed_events cùng checkout_results bảo vệ phía Ordering. Tạo lại request sau khi mất phản hồi chưa có cơ chế trả lại cùng kết quả dựa trên Idempotency-Key của client.

**Độ bền.** Hai publisher dùng FOR UPDATE SKIP LOCKED, confirm, mandatory và retry. Hai consumer dùng ACK thủ công và tách DLQ. Exchange restaurant.events định tuyến đến ordering.catalog.availability.v1 và ordering.payment.results.v1. Exchange restaurant.dlx chuyển thông điệp lỗi sang queue có hậu tố .dead. Producer có thể gửi lại nếu dừng sau confirm và trước khi ghi published. Không tuyên bố exactly-once.

**Điểm cần phân biệt.** Với CASH và TRANSFER, Payment ghi thành công cùng outbox rồi gọi result mỗi khoảng 100 ms trong cửa sổ 4 giây để trả Order[] như API cũ. Mỗi lệnh gọi có timeout riêng nên thời gian thực có thể vượt 4 giây. Kết quả đi qua RabbitMQ nhưng HTTP vẫn chờ. Nếu timeout, cần tra cứu giao dịch trước khi thu lại tiền.

## 4. Danh sách ưu tiên cải tiến

P0 nên xử lý trước khi dùng trong giao dịch thật và trước khi trình diễn tình huống lỗi. P1 tăng giá trị kỹ thuật trực tiếp cho buổi bảo vệ. P2 phù hợp khi mở rộng.

| Ưu tiên | Quan sát từ mã nguồn | Hướng xử lý và tiêu chí nghiệm thu |
|---|---|---|
| P0 | [settle và reconcile](payment-service/src/modules/payments/payments.service.ts#L212) có nhánh hết hạn cục bộ trước khi đối chiếu kết quả giao dịch. Nếu Stripe báo paid sau thời hạn, reconcile lại gọi settle và có thể ghi FAILED. VNPay cũng có nhánh tự hủy theo đồng hồ. | Tách hết hạn tạo phiên khỏi xác nhận tài chính. Khi chưa rõ kết quả, chuyển sang chờ đối soát và giữ đơn. Thử callback đến muộn, trùng, đảo thứ tự. Không cho thu lần hai khi giao dịch đầu có thể đã thành công. |
| P0 | [RealtimeGateway](ordering-service/src/modules/realtime/realtime.gateway.ts) cho tham gia phòng theo trackingCode, [RealtimeService](ordering-service/src/modules/realtime/realtime.service.ts#L18) phát toàn namespace. emitOrderStatusChanged phát cả phòng riêng lẫn toàn namespace, có trackingCode. | Xác thực nhân viên, tách phòng nội bộ, cấp quyền khách theo đơn và giới hạn payload. Thử hai khách và một thu ngân. Khách A không được nhận mã, tổng tiền, thông tin hủy hoặc trạng thái của B. |
| P0 | [begin](payment-service/src/modules/payments/payments.service.ts#L41) có thể gọi abandon khi thao tác DB báo lỗi nhưng chưa xác định được commit. Việc tạo phiên Stripe và ghi session ID cũng diễn ra sau khi đã lưu PENDING. | Khi mất kết nối đúng lúc commit, tra lại theo paymentId trước khi nhả giữ chỗ. Thử dừng sau khi Stripe tạo phiên và trước khi lưu ID. Đảm bảo có thể khôi phục phiên hoặc đưa giao dịch vào danh sách cần xử lý. |
| P1 | Luồng PAID cũ tạo vòng Ordering → Payment → Ordering. Thanh toán tiền mặt có thể trả lỗi sau khi tiền đã được ghi nhận. | Cho frontend mới gọi Payment trực tiếp. Bổ sung API tra cứu theo reference có phân quyền, khóa chống lặp từ client và phản hồi đang đồng bộ. Giữ API cũ trong thời gian chuyển đổi. |
| P1 | Healthcheck service gọi /api/docs-json. Chưa có dashboard theo dõi lỗi, hàng đợi và độ trễ hội tụ. | Tách liveness và readiness, báo rõ trạng thái DB, consumer và broker. Broker mất kết nối vẫn cho ghi outbox nếu DB hoạt động. Liên kết requestId, paymentId, eventId. Đo số pending, tuổi sự kiện cũ nhất, parked, DLQ và thời gian SUCCESS → PAID. |
| P1 | [Script replay](scripts/replay.cjs) chỉ dùng contract của Catalog. Đối soát Payment có thể dừng các bước còn lại của một lượt khi một yêu cầu lỗi. | Thêm replay theo loại sự kiện, kiểm tra ID và chữ ký, giới hạn số lần. Cô lập lỗi từng giao dịch, kiểm tra một bản lỗi không giữ lại các bản tiếp theo. |
| P1 | [RefundController](payment-service/src/modules/payments/payments.controller.ts#L190) ghi nhận hoàn tiền nội bộ. [Báo cáo](ordering-service/src/modules/reports/repositories/report.repository.ts) lọc PAID theo createdAt. | Tách doanh thu đơn, tiền thực thu và hoàn tiền trong định nghĩa báo cáo. Đối chiếu đơn tạo hôm trước, trả hôm sau và hoàn một phần. Chưa có bằng chứng endpoint ghi nhận hoàn tiền tự hoàn tiền qua nhà cung cấp. |
| P1 | README và MESSAGING.md mô tả giai đoạn ba service. SQL khởi tạo mới khác DB Ordering cũ. Test hợp đồng dùng bản OpenAPI đã sinh. | Đồng bộ tài liệu và sơ đồ. Kiểm kê payment_transactions cũ, liên kết đơn, số tiền và giao dịch dở dang trước khi chuyển môi trường. Sinh lại tài liệu từ đúng bản build trong CI. |
| P2 | Một RabbitMQ, một gateway, Socket.IO phát trên tiến trình đang xử lý. Nhiều consumer cùng queue sẽ chia việc cho nhau. | Khi chạy hai Ordering, dùng adapter Socket.IO chia sẻ và kiểm tra khách ở replica khác vẫn nhận sự kiện. Thử mất một nút broker sau khi có cụm dự phòng. |
| P2 | Contract được sao chép giữa project và so khớp văn bản. Chưa có chính sách dọn outbox và processed_events thể hiện trong mã đã khảo sát. | Kiểm thử tương thích phiên bản bằng payload mẫu, nâng cấp từng service. Xác định thời hạn lưu theo cửa sổ phát lại. |

## 5. Bằng chứng kiểm tra

- Đã chạy npm test trên mã hiện tại. Identity 7, Catalog 23, Ordering 69 và Payment 3. Tổng 102 test thuộc 14 suite đều đạt. Ba unit test Payment nằm trong cors.util.spec.ts. Chưa thể dùng con số đó để khẳng định độ bao phủ nghiệp vụ thanh toán.
- Đã kiểm tra TypeScript với tsconfig.build.json và --noEmit trên cả bốn project. Đã chạy npm run contract trên các bản OpenAPI đã sinh, đạt 49 đường dẫn và 31 schema.
- Log tích hợp trước đó ghi nhận thanh toán tách đơn và cả bàn, trùng yêu cầu, chặn hủy, VNPay IPN có chữ ký thử nghiệm khi Ordering dừng, khôi phục sau khởi động, webhook Stripe lặp và chữ ký không hợp lệ. Xem [test thanh toán](test/payments.cjs) và [test sự kiện](test/events.cjs). Log này có trước một số thay đổi về hoàn tiền và hết hạn.
- Chưa chạy lại E2E trên phiên bản mới nhất trong lượt khảo sát. Chưa xác minh database local trực tiếp do không kết nối được PostgreSQL cổng 55938. Chưa thử tải, cụm nhiều nút, cổng thanh toán thật hoặc đo độ trễ. Các rủi ro P0 là kết quả đọc mã, chưa phải biên bản sự cố thực tế.

## 6. Kịch bản bảo vệ đề xuất

Dùng môi trường test cô lập và dữ liệu giả. Chuẩn bị hai màn hình cho trạng thái đơn và RabbitMQ Management. Ghi lại ID và thời điểm từng bước.

1. **Một phút giải thích ranh giới.** Chỉ ra service nào có quyền quyết định giá, trạng thái đơn, số tiền cần thu và kết quả giao dịch. Giải thích vì sao đặt món cần REST ngay cả khi đã có bản sao trạng thái món.
2. **Hai phút chứng minh khả năng phục hồi.** Tạo thanh toán hai đơn trước, sau đó dừng Ordering. Gửi IPN thử nghiệm hợp lệ. Trình bày Payment SUCCESS, outbox và số Ready trên queue. Bật Ordering, kiểm tra hai đơn PAID, bàn được giải phóng nếu không còn đơn hoạt động và queue được ACK.
3. **Một phút chứng minh chống trùng.** Gửi lại đúng IPN và phát lại cùng eventId trong môi trường thử nghiệm. Đếm webhook, bản ghi xử lý và tổng tiền. Giải thích vì sao đây là hai phép thử khác nhau.
4. **Một phút trình bày giới hạn.** Nêu một lỗi chưa xử lý trọn vẹn, cách phát hiện và phương án phục hồi. Ví dụ khi callback đến trễ, cần đối chiếu với nhà cung cấp trước khi cho thanh toán lại.

Ưu tiên hoàn thiện các tình huống trên trước khi bổ sung Saga framework, Kubernetes, service mesh hoặc tách thêm dịch vụ. Hệ thống đã có giữ chỗ, bù trừ và đối soát ở mức ứng dụng. Chưa đủ bằng chứng để gọi đây là một Saga hoàn chỉnh có khả năng phục hồi ở mọi bước.

