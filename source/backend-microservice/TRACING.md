# Distributed tracing với OpenTelemetry và Jaeger

## Chạy demo

Compose dùng NGINX làm API Gateway và bật tracing cho Identity, Catalog, Ordering, Payment. Jaeger lưu trong bộ nhớ. Khởi động lại Jaeger sẽ mất trace cũ. UI và OTLP HTTP chỉ mở trên localhost.

Với database đã tồn tại, áp dụng migration theo thứ tự trước khi cập nhật ứng dụng. Chạy payment-service/migrations/003-late-payments.sql nếu chưa có, sau đó chạy payment-service/migrations/004-tracing.sql trên Payment và catalog-service/migrations/004-tracing.sql trên Catalog. Compose tự chạy migration khi tạo volume mới. Không cần xóa dữ liệu.

Sau khi cấu hình .env theo README, chạy `docker compose up -d --build`. Thực hiện thanh toán qua Gateway, xem X-Trace-Id ở Network trong trình duyệt rồi mở http://localhost:16686/trace/TRACE_ID. Có thể tìm theo service api-gateway hoặc payment-service và thao tác POST /api/payments/checkout-orders. NGINX tiếp nhận traceparent từ client hoặc tạo trace mới. Không cần sửa frontend để xem các bước backend.

Nếu dùng `npm run local`, chạy `docker compose up -d jaeger` và đặt $env:OTEL_EXPORTER_OTLP_ENDPOINT='http://127.0.0.1:4318' trước khi chạy. Proxy Node cục bộ chuyển tiếp header, chỉ gateway NGINX trong Compose có span riêng. Để tắt SDK NestJS, đặt OTEL_SDK_DISABLED=true cho service. Khi không có endpoint, SDK cũng không khởi động.

## Đọc trace

- Payment gọi Ordering để giữ đơn. Với CASH, cùng request đó ghi giao dịch và sự kiện vào payment_outbox_events. Với Stripe và VNPay, callback là một request độc lập, thường có trace ID riêng. Dùng payment ID để tra cứu giao dịch liên quan.
- Cột trace_context lưu traceparent và tracestate nếu có, tách khỏi payload ký. Worker tạo span publish và truyền context mới vào AMQP headers. Ordering tạo span process từ headers và các truy vấn PostgreSQL là span con. Hai span cùng mang messaging.message.id bằng ID Outbox. Catalog dùng cơ chế tương tự với outbox_events.
- Khi Ordering offline, receipt_context giữ context của callback đã xác minh để worker tiếp tục qua span payment.receipt resume. Phát lại từ DLQ giữ W3C headers. Sự kiện cũ không có context bắt đầu trace mới.
- Môi trường demo dùng sampling mặc định. Không công khai Jaeger hoặc dùng thông tin trace để xác thực. SDK NestJS lọc URL chứa query, câu SQL và chi tiết exception trước khi xuất. Kiểm tra cấu hình thu thập tại gateway trước khi dùng dữ liệu thật.

## Kiểm thử tích hợp bằng PowerShell

Dùng test/.env của bộ smoke test và các cổng mặc định.

```powershell
npm run build
docker compose up -d jaeger
docker compose --env-file test/.env -f test/compose.yaml up -d --wait
$env:OTEL_EXPORTER_OTLP_ENDPOINT='http://127.0.0.1:4318'
$env:TRACE_TEST_JAEGER='http://127.0.0.1:16686'
npm run smoke
docker compose --env-file test/.env -f test/compose.yaml stop
```

Bộ test gọi thẳng Payment, đối chiếu ID với Outbox và truy vấn Jaeger để kiểm tra quan hệ publish → process → PostgreSQL. Dòng PASS chứa link mở trace. Kiểm tra gateway riêng bằng cách gửi request đến /api/docs-json qua NGINX và tìm X-Trace-Id trong Jaeger.
