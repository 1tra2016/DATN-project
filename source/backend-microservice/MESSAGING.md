# Giao tiếp giữa ba dịch vụ nhà hàng

## Quyết định kiến trúc

Trước đây Catalog gọi một lần đến POST /api/internal/availability. Nếu Ordering dừng, thông báo có thể mất. Đã gỡ cả client và controller của đường truyền này. Gateway, API công khai, DTO, JWT, phân quyền và namespace Socket.IO /orders giữ nguyên.

| Bên gọi → bên nhận | Kênh | Lý do |
|---|---|---|
| Catalog và Ordering → Identity | GET /api/auth/profile qua HTTP | Cần kết quả xác thực trước khi xử lý yêu cầu |
| Ordering → Catalog | POST /api/internal/items qua HTTP với X-Internal-Key | Xác nhận giá và trạng thái bán ngay khi tạo đơn. Catalog không phản hồi thì trả 503 trước khi ghi đơn |
| Catalog → Ordering | PostgreSQL outbox → RabbitMQ → consumer | Cho phép cập nhật thực đơn khi Ordering hoặc broker đang dừng |
| Ordering → frontend | Socket.IO, menu:item-availability-changed, dữ liệu {itemId, isRemain} | Cập nhật màn hình gần thời gian thực |

Mỗi dịch vụ chỉ truy cập database của mình. Catalog là nguồn dữ liệu chuẩn. Bản sao trạng thái tại Ordering có thể chậm và chỉ chứa những món đã phát sinh sự kiện. Khi kết nối lại, client cần đọc lại thực đơn qua REST.

## Hợp đồng và định tuyến

Chỉ triển khai một routing key `catalog.item.availability.changed.v1`. Ví dụ thông điệp JSON hợp lệ

```json
{
  "eventId": "6b572720-967e-4e47-bad6-e7028ec8592f",
  "eventType": "catalog.item.availability.changed",
  "version": 1,
  "occurredAt": "2026-12-21T07:00:00.000Z",
  "data": {"itemId": 42, "isRemain": false, "itemVersion": 3}
}
```

version xác định cấu trúc thông điệp. itemVersion tăng riêng cho từng món để xử lý sự kiện đến sai thứ tự. Khi thay đổi hợp đồng thiếu tương thích, tạo phiên bản và binding mới. Hai service tự khai báo cùng topology bền vững, vì vậy Catalog có thể gửi khi Ordering chưa chạy.

| Thành phần | Tên | Cấu hình |
|---|---|---|
| Exchange nghiệp vụ | restaurant.events | topic, binding theo routing key trên |
| Queue chính | ordering.catalog.availability.v1 | quorum, prefetch 8, ACK thủ công, delivery-limit 5 |
| Exchange lỗi | restaurant.dlx | direct, key ordering.catalog.availability.v1 |
| Queue lỗi | ordering.catalog.availability.v1.dead | quorum |

Queue chính dùng dead-letter strategy at-least-once và overflow reject-publish theo [hướng dẫn quorum queues](https://www.rabbitmq.com/docs/quorum-queues). Broker chạy một nút với volume rabbit-data nên chưa có dự phòng khi mất máy.

## Tính nhất quán và xử lý lỗi

1. Cả PATCH /api/items/:id và PATCH /api/items/:id/availability khóa dòng món. Nếu isRemain đổi, Catalog ghi món, tăng catalog_item_versions và thêm outbox_events trong cùng transaction. Rollback hủy cả ba thao tác. Ghi lại cùng trạng thái không tạo sự kiện.
2. Worker kiểm tra mỗi 500 ms khi rảnh. Khi kết nối sẵn sàng, worker lấy từng dòng đến hạn bằng FOR UPDATE SKIP LOCKED và giữ khóa trong lúc gửi. Thông điệp persistent, mandatory, timeout 5 giây. Chỉ đánh dấu published sau khi broker xác nhận và không trả lại thông điệp vì thiếu tuyến. Xem [publisher confirms](https://www.rabbitmq.com/docs/confirms). published chưa chứng minh Ordering đã xử lý.
3. Khi mất kết nối, worker chờ kết nối lại. Lỗi gửi tăng thời gian chờ từ 1 giây đến tối đa 60 giây, sau 12 lần lỗi chuyển parked. Nếu broker đã nhận nhưng transaction cập nhật outbox thất bại, lần gửi tiếp theo giữ nguyên eventId.
4. Ordering kiểm tra JSON, kiểu dữ liệu và phiên bản. Sai hợp đồng thì NACK không requeue để chuyển DLQ. Trong transaction, INSERT processed_events với khóa event_id và ON CONFLICT DO NOTHING loại bản trùng. UPSERT item_availability chỉ áp dụng phiên bản lớn hơn. Bản cũ hoặc trùng được ACK sau commit và không phát lại Socket.IO.
5. Ordering phát Socket.IO khi đang giữ khóa dòng trước commit. Lỗi đồng bộ làm rollback. Lỗi xử lý được thử tối đa bốn lần trong một lần nhận, giữ thông điệp chưa ACK và chờ lần lượt 250 ms, 1 giây, 4 giây. Hết lượt thì NACK vào DLQ. Mất kênh có thể khiến broker giao lại, delivery-limit là giới hạn riêng.
6. Socket.IO nằm ngoài transaction PostgreSQL. Tiến trình dừng sau emit và trước commit có thể gây thông báo trùng hoặc tạm thời sai. Máy khách ngoại tuyến có thể bỏ lỡ thông báo. Không có bảo đảm exactly-once. Trước khi tăng số replica Ordering cần adapter Socket.IO dùng chung.

## Cài đặt và migration

Chạy từ source/backend-microservice. Máy mới chưa có .env gốc chạy `node scripts/init.cjs` một lần. Giữ nguyên thông tin đăng nhập nếu đã có volume. Trên máy đã cài đủ dependency có thể bỏ qua setup.

```powershell
npm run setup
npm run broker:init
npm run broker:up
npm run local
```

local đọc .env gốc, tự áp dụng migration trên PostgreSQL local cổng 55938. Chạy riêng start:dev đọc .env của từng project. broker:init bổ sung thông tin còn thiếu, không thay thế giá trị đã điền. Kiểm tra RABBITMQ_HOST, RABBITMQ_PORT, RABBITMQ_USER và RABBITMQ_PASSWORD ở Catalog và Ordering nếu dùng máy chủ riêng. Không đưa mật khẩu vào Git. Với RabbitMQ cài trực tiếp, bỏ qua broker:up và broker:stop. Dừng local bằng Ctrl+C rồi chạy `npm run broker:stop` nếu dùng Docker.

[Management UI](http://127.0.0.1:15672) và AMQP 5672 chỉ công khai trên loopback theo mặc định. Kiểm tra số consumer, Ready, Unacked, DLQ và tuổi dòng pending lâu nhất. Khi dùng Compose với volume trống, PostgreSQL chạy các SQL theo thứ tự. Với volume Compose đã có dữ liệu, sao lưu rồi chạy trước khi khởi động bản backend mới

```powershell
docker compose up -d --wait catalog-db ordering-db
Get-Content -Raw catalog-service/migrations/002-availability.sql | docker compose exec -T catalog-db psql -U catalog -d catalog -v ON_ERROR_STOP=1
Get-Content -Raw ordering-service/migrations/002-availability.sql | docker compose exec -T ordering-db psql -U ordering -d ordering -v ON_ERROR_STOP=1
```

Nếu đã tùy chỉnh user hoặc database, thay giá trị -U và -d tương ứng. Hai migration chỉ thêm bảng và chỉ mục, không tạo sự kiện cho dữ liệu cũ.

## Phục hồi

Kiểm tra log theo eventId, tình trạng binding và kết nối database trước khi phát lại. Với lỗi gửi từ Catalog, xem last_error và chỉ đặt lại dòng đã xác minh trên database Catalog.

```sql
SELECT status, count(*), min(created_at) FROM outbox_events GROUP BY status;
SELECT id, retry_count, last_error FROM outbox_events WHERE status='parked';
UPDATE outbox_events SET status='pending', retry_count=0, available_at=now(), last_error=NULL
WHERE id='6b572720-967e-4e47-bad6-e7028ec8592f' AND status='parked';
```

Thay UUID ví dụ bằng ID thực tế. Với lỗi tiêu thụ, kiểm tra thông điệp đầu DLQ. Sau khi khắc phục nguyên nhân, chạy `npm run build` rồi `npm run dlq:replay -- <eventId>` với ID đó. Script đọc cấu hình gốc, kiểm tra ID và hợp đồng, gửi lại cùng ID rồi ACK bản gốc khi đã xác nhận định tuyến. Thông điệp sai hợp đồng cần điều tra riêng. Không tự động quay vòng DLQ. Chưa có lịch dọn outbox và processed_events. Cần xác định thời hạn lưu phù hợp với khoảng thời gian có thể phát lại.

<a id="kiem-thu"></a>
## Kiểm thử

Dùng môi trường Docker thử nghiệm riêng, PostgreSQL 55937, AMQP 35672, management 45672 và ba API 49101–49103. Bộ test chủ động dừng và bật lại broker thử nghiệm. Chạy với Docker CLI đang hoạt động và queue thử nghiệm sạch.

```powershell
npm run build
npm test
node test/setup.cjs
docker compose --env-file test/.env -f test/compose.yaml up -d --wait
npm run test:events
docker compose --env-file test/.env -f test/compose.yaml down
```

Đã chạy build ba project và 121 test thuộc 13 suite. Bộ test:events bao gồm smoke và đối chiếu hợp đồng với backend gốc, đạt 49 đường dẫn, 63 thao tác, 31 schema. Đây là đối chiếu tĩnh, không phải số API được gọi trực tiếp.

- Đã kiểm tra đăng nhập, refresh, phân quyền, tạo đơn qua Catalog, thanh toán tiền mặt, giải phóng bàn, báo cáo, hủy, hết món và Catalog ngừng phục vụ.
- Đã kiểm tra rollback, publisher confirm, nhận sự kiện bằng socket.io-client, cập nhật trùng, event trùng và sai thứ tự, Ordering dừng rồi phục hồi, broker dừng rồi phục hồi, retry thành công, sai phiên bản, hết retry, DLQ và replay. Tháo binding khiến publisher giữ lại sự kiện và gửi thành công khi nối lại. Các lỗi 500 và 503 có chủ đích trong kịch bản mô phỏng lỗi.
- Đã chạy local với PostgreSQL thật, xác nhận Swagger JSON trả HTTP 200 tại 3000 và 39101–39103, queue có một consumer và Management UI phản hồi.
- Chưa chạy giao diện trình duyệt, cổng thanh toán hoặc SMTP bên ngoài vì phạm vi kiểm thử dùng client Socket.IO và thanh toán tiền mặt. Chưa build toàn bộ image ứng dụng, thử tải, chạy cụm nhiều nút hoặc cưỡng bức dừng đúng giữa confirm và commit. Môi trường kiểm thử dùng tiến trình Node và một broker.

## Tệp triển khai

Các đường dẫn dưới đây tính từ thư mục backend-microservice hoặc từ project ghi ở đầu dòng.

- Gốc — compose.yaml, .env.example, package.json, package-lock.json, README.md, MESSAGING.md, scripts/init.cjs, scripts/broker-init.cjs, scripts/local.cjs và scripts/replay.cjs.
- Cả Catalog và Ordering — package.json, package-lock.json, .env.example, src/internal.ts, src/messaging/availability.contract.ts và src/messaging/broker.ts. Hai project cài amqplib và amqp-connection-manager độc lập.
- Catalog — [002-availability.sql](catalog-service/migrations/002-availability.sql) tạo catalog_item_versions và outbox_events. Sửa src/app.module.ts, src/modules/items/item.module.ts và item.service.ts. Thêm src/messaging/outbox.ts, outbox.publisher.ts và outbox.spec.ts. Gỡ src/modules/items/ordering.client.ts.
- Ordering — [002-availability.sql](ordering-service/migrations/002-availability.sql) tạo processed_events và item_availability. Sửa src/modules/realtime/realtime.module.ts. Thêm src/messaging/availability.consumer.ts và availability.spec.ts. Gỡ src/modules/realtime/internal.controller.ts.
- Kiểm thử — test/compose.yaml, test/setup.cjs, test/contract.cjs, test/smoke.cjs và test/events.cjs.

## Hướng tách Payment sau này

Payment, webhook và IPN hiện vẫn ở Ordering. Khi tách, Payment sẽ sở hữu giao dịch và database riêng, kiểm tra chữ ký Stripe/VNPay, mã tham chiếu, số tiền, loại tiền và chống xử lý lặp theo định danh giao dịch hoặc webhook. Khởi tạo thanh toán vẫn cần phản hồi trực tiếp cho client. Kết quả xác minh và outbox được ghi trong một transaction cục bộ. Ordering sẽ đối chiếu đơn, số tiền và trạng thái hợp lệ trước khi cập nhật, chống trùng và ACK sau commit. Cần đối soát định kỳ các giao dịch còn chờ.

Các khóa dự kiến gồm payment.payment.succeeded.v1, payment.payment.failed.v1, ordering.order.created.v1, ordering.order.cancelled.v1 và ordering.order.paid.v1. Chưa có publisher hoặc consumer cho các khóa này. Có thể bổ sung correlationId khi cần liên kết nhiều sự kiện của cùng luồng.
