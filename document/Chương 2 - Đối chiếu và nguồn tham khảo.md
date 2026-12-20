# Chương 2 – Phiếu rà soát và nguồn tham khảo

Phần A nằm trực tiếp trong bản báo cáo thử nghiệm. Các số trong ngoặc vuông dẫn đến danh sách ở phần C, đánh số riêng cho chương này.

## B. Nội dung cần tác giả xác nhận

- **2.1–2.2**. Mốc bàn giao 15/12/2026 và mã nguồn cho thấy backend modular monolith. Nếu có nhánh triển khai microservices mới hơn, cần đối chiếu trước khi đổi cách mô tả. Saga và transactional outbox là phương án tham khảo cho khoảng trống giữa ghi dữ liệu và phát sự kiện. Chưa có căn cứ coi đây là quyết định đã chốt.
- **2.3.2 và 2.4.2**. Lập luận về SSR cho lần mở liên kết QR, bố cục Next.js cho các nhóm màn hình và EC2 cho thử nghiệm nhiều thiết bị được suy ra từ cấu hình và cách sử dụng. Cần xác nhận nếu muốn trình bày như động cơ lựa chọn ban đầu. Chưa có căn cứ về chi phí.
- **2.3.5**. Mục 3.7.2 nêu phòng theo đơn hoặc phiên bàn. Trong realtime.gateway.ts chỉ thấy join-order-tracking theo trackingCode. Cần xác nhận phòng theo phiên bàn có ở phiên bản khác hay thuộc thiết kế. Việc truy vấn lại sau mất kết nối là yêu cầu, chưa xác nhận mọi màn hình đã thực hiện.
- **2.3.6**. Chưa xác định giao dịch thử VNPay và Stripe dùng môi trường thật hay thử nghiệm. Chương này chỉ trình bày cơ chế tích hợp.

## C. Nguồn đối chiếu theo mục

Đường dẫn tính từ thư mục dự án. Trong bảng, BE là source/backend/src, FE là source/frontend, PT là source/performance-tests. Hai tài liệu nền là [Knowledge Transfer Document](Knowledge%2520Transfer%2520Document.md) và [Project Memory](Project%2520Memory.md). Đối chiếu Chương 1 và các mục 3.4–3.7 của báo cáo, cùng các đề mục 2.1–2.5 trong mẫu chi tiết.

| Mục | Nguồn ngoài | Căn cứ nội bộ |
|---|---|---|
|2.1.1–2.1.4|18, 19, 1–3|BE/app.module.ts, BE/main.ts, BE/modules/orders/orders.service.ts, Project Memory D03|
|2.2.1–2.2.4|1, 2|Knowledge Transfer Document mục 2–3, Project Memory D03–D08, BE/modules/orders/orders.service.ts|
|2.2.5–2.2.6|2–4, 7, 22|Project Memory D09–D10, BE/modules/orders/payments.controller.ts và stripe-payment.service.ts trong cùng thư mục|
|2.3.1|5, 25|BE/app.module.ts, BE/main.ts, BE/modules/orders/orders.service.spec.ts|
|2.3.2|10, 11, 24|FE/user-mobile-web/vite.config.ts, react-router.config.ts và app/global.css trong cùng dự án, FE/admin-web/src/app/layout.tsx, FE/admin-web/src/styles/globals.css|
|2.3.3|7, 8|BE/app.module.ts, BE/modules/orders/orders.service.ts (transaction, pessimistic_write)|
|2.3.4|6, 20|FE/admin-web/src/auth.ts, BE/modules/auth/strategies/jwt.strategy.ts, BE/common/guards/roles.guard.ts|
|2.3.5|9, 26|BE/modules/realtime/realtime.gateway.ts, Project Memory D11|
|2.3.6|16, 17, 27|BE/modules/orders/payments.controller.ts, BE/modules/orders/orders.service.ts, BE/modules/uploads/uploads.service.ts, BE/modules/mail/mail.module.ts và mail.service.ts|
|2.4.1–2.4.2|12–14|docker-compose.yml, Project Memory D12, Knowledge Transfer Document mục 2|
|2.4.3|15, 21, 23|BE/modules/orders/orders.service.spec.ts, FE/user-mobile-web/server/db/test-database.spec.ts, PT/menu-load.js, PT/order-load.js, PT/mixed-workload.js, PT/utils/config.js|
|2.5|Tổng hợp 2.1–2.4|Project Memory D03–D12 và các tệp trên|

## Danh mục nguồn ngoài

[1] [Microsoft Learn – Microservices Architecture Style](https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/microservices)

[2] [Microservices.io – Database per service](https://microservices.io/patterns/data/database-per-service.html)

[3] [Microservices.io – Saga](https://microservices.io/patterns/data/saga.html)

[4] [AWS – Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)

[5] [NestJS – Modules](https://docs.nestjs.com/modules)

[6] [NestJS – Authorization](https://docs.nestjs.com/security/authorization)

[7] [PostgreSQL – Transactions](https://www.postgresql.org/docs/current/tutorial-transactions.html)

[8] [TypeORM – Transactions](https://typeorm.io/docs/transactions/)

[9] [Socket.IO – Delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/)

[10] [React – Thinking in React](https://react.dev/learn/thinking-in-react)

[11] [Next.js – Layouts and Pages](https://nextjs.org/docs/app/getting-started/layouts-and-pages)

[12] [Docker Compose](https://docs.docker.com/compose/)

[13] [AWS – What is Amazon EC2?](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/concepts.html)

[14] [NGINX Reverse Proxy](https://docs.nginx.com/nginx/admin-guide/web-server/reverse-proxy/)

[15] [Grafana k6 – Thresholds](https://grafana.com/docs/k6/latest/using-k6/thresholds/)

[16] [Amazon S3 – Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)

[17] [Stripe – Fulfill orders](https://docs.stripe.com/checkout/fulfillment)

[18] [MDN – Overview of HTTP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview)

[19] [Microsoft Learn – Common web application architectures](https://learn.microsoft.com/en-us/dotnet/architecture/modern-web-apps-azure/common-web-application-architectures)

[20] [RFC 7519 – JSON Web Token (JWT)](https://www.rfc-editor.org/rfc/rfc7519)

[21] [Jest – Getting Started](https://jestjs.io/docs/getting-started)

[22] [Microservices.io – Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)

[23] [Vitest – Getting Started](https://vitest.dev/guide/)

[24] [React Router – Rendering Strategies](https://reactrouter.com/start/framework/rendering)

[25] [NestJS – OpenAPI (Swagger)](https://docs.nestjs.com/openapi/introduction)

[26] [Socket.IO – Rooms](https://socket.io/docs/v4/rooms/)

[27] [Kết nối Cổng thanh toán VNPAY](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html)
