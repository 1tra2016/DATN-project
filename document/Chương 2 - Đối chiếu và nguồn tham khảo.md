# Chương 2 – Đối chiếu với mã nguồn và nguồn tham khảo

**Ngày rà soát 21/12/2026.** Bản đọc chính là [Báo cáo thử nghiệm đã cập nhật chương 2](<Báo cáo đồ án tốt nghiệp - thử nghiệm.docx>). Phiếu này lưu bằng chứng, nhận định và thông tin thử nghiệm để phục vụ biên soạn. Các số trong ngoặc vuông của chương dẫn tới danh mục cuối phiếu. Khi ghép danh mục toàn báo cáo cần đánh số lại đồng bộ.

## 1. Phạm vi và mức độ chắc chắn

- **Mã nguồn** xác nhận các thành phần được gọi, luồng dữ liệu, cấu hình và phiên bản ghi trong tệp khóa. Dockerfile và Compose cho biết cấu hình dự kiến. Tệp kiểm thử cho biết tình huống được mô tả, chưa tự chứng minh kết quả chạy.
- **Suy luận** là tác dụng kỹ thuật phù hợp với bài toán. Cột này không thay cho phát biểu về động cơ của tác giả hay kết quả đo.
- **Tác giả** xác nhận bản bốn dịch vụ mới chạy trên máy cá nhân và chưa chạy lại k6. VNPay và Stripe được thử thủ công ở sandbox/test mode. Tác giả cho biết đã thử thủ công phần lưu ảnh và email. Chưa xác minh nhà cung cấp lưu trữ, máy chủ SMTP hay phạm vi các ca đã thử.
- **Lịch sử** theo [Project Memory](Project%2520Memory.md) mục D12, [Knowledge Transfer Document](Knowledge%2520Transfer%2520Document.md) và xác nhận của tác giả. EC2 và VPS trong tài liệu cũ chỉ cùng môi trường Ubuntu chạy Compose và Nginx với HTTPS. Tác giả đã quen AWS nên thấy dễ tiếp cận. Chưa có so sánh chi phí. Không gán môi trường này hoặc số liệu k6 cũ cho bản bốn dịch vụ.

Đã quét các cây mã nguồn, tệp cấu hình, SQL, Dockerfile và tệp khóa, rồi đọc các điểm khởi chạy, đăng ký mô-đun, lời gọi, xử lý nghiệp vụ và kiểm thử liên quan. Loại thư mục phụ thuộc, sản phẩm biên dịch, dữ liệu chạy cục bộ và bí mật. Không chạy lại ứng dụng hoặc kiểm thử tải trong lần biên soạn này. Bản làm việc trên đĩa bao gồm cả tệp chưa commit.

## 2. Đối chiếu outline với chương đã chỉnh

| Mục | Điều chỉnh và căn cứ |
|---|---|
| 2.1 | Giữ client–server và modular monolith làm nền so sánh. Đổi microservices từ kiến trúc mục tiêu thành kiến trúc backend hiện tại. Đối chiếu phạm vi giao dịch thay vì khẳng định kiến trúc mới nhanh hơn. |
| 2.2.1–2.2.4 | Dùng tên Identity, Catalog, Ordering, Payment. Phân biệt giao tiếp qua gateway, lời gọi trực tiếp và sự kiện. Bổ sung bản chụp món để giải thích quyền sở hữu dữ liệu. |
| 2.2.5–2.2.6 | Giải thích Transactional Outbox, nhất quán cuối cùng, tính lũy đẳng và giới hạn của timeout. Bỏ đoạn Saga vì chưa đủ căn cứ xác lập một quy trình Saga hoàn chỉnh. Giữ ví dụ khoản thu đến muộn ở mức khái niệm. |
| 2.3.1–2.3.4 | Giữ nền tảng NestJS, React, PostgreSQL, TypeORM. Bổ sung TanStack Query, phân biệt phiên đăng nhập, quyền theo vai trò và kiểm tra lời gọi nội bộ. |
| 2.3.5–2.3.6 | Giới hạn mô tả phòng Socket.IO theo mã theo dõi đơn. Phân biệt webhook, IPN và URL quay về. Nêu giao diện S3 vì endpoint có thể tùy chỉnh. |
| 2.3.7 | Bổ sung RabbitMQ. Mục 2.2.3 nêu vai trò trung gian, mục này giải thích cách định tuyến, xác nhận và giữ thông điệp lỗi. |
| 2.4.1–2.4.2 | Tách Nginx làm gateway hiện tại và reverse proxy ở phiên bản trước. EC2 chỉ xuất hiện ở bối cảnh lịch sử. |
| 2.4.3–2.4.4 | Thêm OpenTelemetry và Jaeger, giải thích vì sao phải lưu ngữ cảnh qua Outbox. Chuyển công cụ kiểm thử sang 2.4.4, giữ khái niệm p95, checks và thresholds. Thông số môi trường, quy trình và kết quả thuộc chương triển khai, đánh giá. |
| 2.5 | Tổng hợp theo yêu cầu đặt món và thanh toán. Dành trình tự xử lý, tên bảng, khóa và điều kiện chuyển trạng thái cho chương thiết kế. |

## 3. Phiên bản và bằng chứng

Đường dẫn tính từ gốc dự án. **M** = `source/backend-microservice`. **I, C, O, P** lần lượt là `identity-service`, `catalog-service`, `ordering-service`, `payment-service` dưới M. **A, U** là `source/frontend/admin-web`, `source/frontend/user-mobile-web`. **B** = `source/backend`. **K** = `source/performance-tests`. Khi ghi `O/orders` trong phần diễn giải, thư mục mô-đun tương ứng là `O/src/modules/orders`.

Phiên bản npm lấy từ package-lock.json của từng dự án, riêng U dùng pnpm-lock.yaml. Phiên bản ảnh lấy từ Dockerfile hoặc Compose, không suy ra phiên bản vá của tag động. Mỗi hàng dưới có căn cứ sử dụng ngoài danh sách phụ thuộc.

| Công nghệ, thành phần | Đã xác minh trong mã hoặc cấu hình | Sự phù hợp suy ra | Tệp đối chiếu |
|---|---|---|---|
| Node.js 24, TypeScript 5.9.3, NestJS 11.1.27, class-validator 0.15.1 · I/C/O/P | Mỗi dịch vụ có bootstrap, mô-đun, controller và kiểm tra dữ liệu đầu vào | Có thể tách tiến trình mà vẫn giữ cách tổ chức lớp quen thuộc của B | Mỗi dịch vụ có Dockerfile, tsconfig.json, src/main.ts, src/app.module.ts. Ví dụ P/src/modules/payments/dtos/refund-payment.dto.ts |
| Swagger cho NestJS 11.4.5, OpenAPI · I/C/O/P và gateway | Sinh đặc tả từng dịch vụ, phục vụ bản tổng hợp và đối chiếu tuyến | Phát hiện sai lệch giao diện công khai sau khi tách dịch vụ | src/main.ts, M/gateway/openapi.json, M/test/contract.cjs, B/openapi.json |
| PostgreSQL 17 Alpine, TypeORM 1.0.0, pg 8.22.0 · I/C/O/P | Nguồn dữ liệu riêng, thực thể, giao dịch và SQL tham số hóa. Payment dùng nhiều truy vấn SQL qua DataSource | Ràng buộc, khóa và tính nguyên tử trong từng miền | M/compose.yaml, migrations/001-schema.sql và src/app.module.ts mỗi dịch vụ, O/src/modules/orders/orders.service.ts, P/src/modules/payments/payments.service.ts |
| Passport JWT 4.0.1, @nestjs/jwt 11.0.2, bcryptjs 3.0.3 · I | Kiểm tra Bearer token và tài khoản, làm mới phiên qua cookie HttpOnly, băm refresh token | Tập trung kiểm tra tài khoản và quản lý phiên | I/src/modules/auth/{auth.controller.ts,auth.service.ts,strategies/jwt.strategy.ts} |
| Next.js 16.2.9, React 19.2.4, TypeScript 5.9.3, Node.js 20 Alpine · A | App Router, layout, màn hình thu ngân và quản trị | Dùng chung bố cục theo nhóm màn hình | A/Dockerfile, A/src/app/layout.tsx, A/src/components/features/cashier/cashier_order/PaymentPanel.tsx |
| Auth.js qua next-auth 5.0.0-beta.31 · A | Credentials, quản lý phiên, chuyển tiếp cookie khi gọi API refresh | Tích hợp tài khoản backend với phiên Next.js | A/src/auth.ts, A/src/lib/constants.ts |
| React 19.2.7, React Router 8.1.0, Vite 8.1.0, TypeScript 7.0.2, Node.js 22 · U | SSR được bật, trang chính đọc tableId và gọi API | Liên kết QR mở thẳng giao diện bàn. Bật SSR không chứng minh mọi dữ liệu món được tải ở máy chủ | U/Dockerfile, U/react-router.config.ts, U/vite.config.ts, U/app/routes/_index.tsx |
| TanStack Query 5.101.2 · U | useQuery và useMutation, khóa truy vấn chứa mã bàn | Tách dữ liệu tra cứu theo bàn | U/app/routes/_index.tsx, U/app/lib/customer-api.ts |
| Tailwind CSS 4.3.1 · A và 4.3.2 · U | CSS nhập Tailwind và các thành phần dùng lớp tiện ích | Điều chỉnh bố cục trên nhiều kích thước màn hình | A/src/styles/globals.css, U/app/global.css, U/app/routes/_index.tsx |
| Agent Native Core 0.226.0, Drizzle ORM 0.45.2 · U | Plugin Vite, khởi tạo DB, schema và tầng migration riêng | Thuộc hạ tầng ứng dụng web. Chưa thấy căn cứ coi bảng orders tại U là nguồn chuẩn của đơn hàng. Không thêm mục ORM thứ hai vào lý thuyết nghiệp vụ | U/vite.config.ts, U/server/db.ts, U/drizzle/schema.ts, U/drizzle.config.ts, U/app/lib/customer-api.ts, docker-compose.yml gốc |
| Socket.IO 4.8.3 · O, client 4.8.3 · A và 4.8.4 · U | Namespace /orders, phát chung và theo phòng order:track theo trackingCode, khách đăng ký lại khi kết nối | Chuyển cập nhật đến trình duyệt. Không bảo đảm phát lại mọi sự kiện bị lỡ | O/src/modules/realtime/{realtime.gateway.ts,realtime.service.ts}, A/src/lib/socket.ts, A/src/hooks/use-realtime.ts, U/app/hooks/use-order-realtime.ts |
| qrcode 1.5.4 · O | Tạo QR từ URL tham gia bàn | Giảm thao tác nhập mã bàn | O/src/modules/tables/table.service.ts, U/app/routes/_index.tsx |
| VNPay qua nestjs-vnpay 1.1.0 và vnpay 2.5.0, Stripe SDK 23.2.0 · P | VNPay bật testMode, SHA512, kiểm tra return và IPN. Stripe Checkout, kiểm tra chữ ký trên raw body và đối chiếu phiên | Đối chiếu khoản thu với giao dịch phía máy chủ | P/src/main.ts, P/src/modules/payments/{payments.module.ts,payments.controller.ts,payments.service.ts,stripe-payment.service.ts} |
| AWS SDK S3 và presigner 3.1080.0 · C | Ký URL PUT, giao diện quản trị gửi ảnh | Cho phép tải trực tiếp với quyền tạm thời | C/src/modules/uploads/uploads.service.ts, A/src/components/features/Menu/ImageUploader.tsx, M/compose.yaml |
| @nestjs-modules/mailer 2.3.7, SMTP · I | Cấu hình transport, gửi OTP khôi phục mật khẩu | Tách gửi thư khỏi logic kiểm tra mã | I/src/modules/mail/{mail.module.ts,mail.service.ts}, I/src/modules/auth/auth.service.ts |
| RabbitMQ 4-management, amqp-connection-manager 4.1.15, amqplib 0.10.9 · C/O/P | Topic exchange, quorum queue, xác nhận phát, ack/nack và hàng đợi lỗi | Chuyển giao khác thời điểm và thử lại khi gặp lỗi | M/compose.yaml, C và P/src/messaging/{broker.ts,outbox.publisher.ts}, O/src/messaging/{payment.broker.ts,payment.consumer.ts,availability.consumer.ts} |
| OpenTelemetry SDK Node 2.2.0, OTLP HTTP 0.208.0, Jaeger 2.23.0 | Instrumentation HTTP, Undici và pg. Context W3C trong Outbox, AMQP headers, phát lại từ DLQ. Nginx xuất OTLP qua gRPC | Liên kết thao tác đồng bộ và bất đồng bộ | src/tracing.ts của bốn dịch vụ, C/O/P src/messaging/trace.ts, C/P migrations/004-tracing.sql, M/scripts/replay.cjs, M/test/trace.cjs, M/TRACING.md |
| Docker, Compose, Nginx alpine-otel · M | Build riêng, mạng dữ liệu riêng, gateway chuyển tiếp HTTP và nâng cấp kết nối, trả X-Trace-Id | Có điểm truy cập chung và có thể đóng gói riêng | M/gateway/{Dockerfile,default.conf}, M/compose.yaml, Dockerfile từng dịch vụ. Chưa chốt bản Docker Engine, Compose hoặc bản vá Nginx |
| EC2, Ubuntu, HTTPS · giai đoạn trước | Có xác nhận lịch sử, chưa có cấu hình chứng minh triển khai backend mới trên EC2 | AWS quen thuộc và dễ tiếp cận theo tác giả | Project Memory D12, Knowledge Transfer Document, DOCKER.md, docker-compose.yml gốc |
| Jest 30.4.2 · I/C/O/P, Vitest 4.1.10 · U, Node.js cho kiểm thử tích hợp | Kiểm thử đơn vị, hợp đồng, thanh toán, sự kiện và truy vết | Đối chiếu cả hành vi từng thành phần và luồng liên dịch vụ | O/src/modules/orders/orders.service.spec.ts, U/app/lib/customer-api.spec.ts, M/test/{contract,smoke,payments,late-payments,events,trace}.cjs |
| Grafana k6 · K | Các kịch bản tải và ngưỡng quan sát thời gian phản hồi, tỷ lệ lỗi, checks | Đặt căn cứ đánh giá hiệu năng khi có lần chạy tương ứng | K/{menu-load,order-load,mixed-workload,order-lifecycle}.js, K/utils/config.js, run-mixed-monitor.sh. Chưa chốt phiên bản trình chạy |

## 4. Ranh giới và luồng nghiệp vụ đã kiểm tra

| Nội dung | Kết quả đọc mã | Bằng chứng bổ sung |
|---|---|---|
| Quyền ghi dữ liệu | Identity sở hữu người dùng và token. Catalog giữ danh mục, món và phiên bản thay đổi. Ordering giữ bàn, đơn, dòng món, yêu cầu hủy, giữ chỗ, kết quả checkout và bản sao tình trạng món. Payment giữ giao dịch, liên kết mã đơn, webhook, hoàn tiền, ngoại lệ và sự kiện chờ gửi. Không thấy truy vấn liên cơ sở dữ liệu trong các luồng khảo sát. | migrations của từng dịch vụ, O/migrations/003-reservations.sql, P/migrations/003-late-payments.sql, M/compose.yaml |
| Điều hướng và bảo vệ | Nginx chuyển auth/users đến I, món và uploads đến C, orders/tables/reports và Socket.IO đến O, payments đến P. Gateway xóa hai header khóa nội bộ. Các profile guard ở C/O/P gọi I với Authorization. O gọi C bằng x-internal-key. Giữa P và O, API giữ chỗ, kết quả và giải phóng dùng x-payment-key. Luồng O gọi P khi chuyển đơn sang PAID chuyển tiếp Authorization của người dùng. | M/gateway/default.conf, C/O/P src/profile.guard.ts, O/src/internal.ts, C/src/modules/items/internal.controller.ts, O/src/modules/orders/{orders.service.ts,reservation.controller.ts} |
| Đặt món và thay đổi thực đơn | O gọi C theo danh sách mã món. Thiếu thông tin tin cậy do C không khả dụng thì trả lỗi 503. O lưu item_snapshot và price_at_order. C ghi thay đổi isRemain và outbox trong cùng giao dịch. O dùng eventId chống trùng và itemVersion để bỏ thông tin cũ rồi phát qua Socket.IO. | O/src/modules/orders/{catalog.client.ts,orders.service.ts}, C/src/modules/items/item.service.ts, C/src/messaging/outbox.ts, O/src/messaging/availability.consumer.ts |
| Thanh toán | P ghi dấu khởi tạo trước khi yêu cầu O giữ chỗ. O kiểm tra tập đơn và tính tổng. Đơn thanh toán trực tuyến phải là SERVED, điều kiện thu thủ công có phạm vi khác. Mỗi payment_transactions là một lần thanh toán. payment_attempts chỉ là nhật ký tạm để phục hồi khởi tạo. P dùng khóa hàng và khóa tư vấn theo mã đơn. O đối chiếu kết quả trước khi cập nhật đơn và bàn. | P/src/modules/payments/payments.service.ts, các hàm begin, settle, applyReceipt, reconcile. O/src/modules/orders/orders.service.ts, các hàm reserve, applyPayment |
| Lỗi và đối soát | Khi có xác nhận thu tiền nhưng O tạm ngừng, P lưu thời điểm xác nhận để thử kiểm tra lại. Khi thu muộn hoặc trùng tập đơn, P giữ giao dịch thành công trước đó, ghi SUCCEEDED_LATE cho lần bất thường và tạo payment_exceptions. Sự kiện đối soát có hàng đợi riêng. Chưa thấy consumer tự động hoàn tiền. API nội bộ ghi nhận kết quả hoàn tiền thủ công. | P/migrations/003-late-payments.sql, P/src/modules/payments/{payments.service.ts,payments.controller.ts}, P/src/messaging/broker.ts, M/LATE-PAYMENTS.md, M/test/late-payments.cjs |
| Phát và nhận lại | Publisher khóa bản ghi chờ phát bằng FOR UPDATE SKIP LOCKED, chờ xác nhận, lùi thời gian thử và chuyển parked khi vượt giới hạn. Consumer xác nhận sau xử lý, thử lại có giới hạn, chuyển lỗi sang DLQ. Mã sự kiện lưu tại processed_events. Hợp đồng thanh toán kiểm tra HMAC-SHA256. Không suy rộng HMAC cho mọi sự kiện hoặc bảo đảm đúng một lần trên toàn hệ thống. | C/P src/messaging/outbox.publisher.ts, O/src/messaging/{payment.consumer.ts,payment.contract.ts,availability.consumer.ts,availability.contract.ts}, M/scripts/replay.cjs |
| Truy vết | Khi có endpoint, SDK khởi động trước NestJS. C và P lưu trace_context trên Outbox. P còn lưu receipt_context khi hoãn xác minh. Span phát và nhận liên kết qua AMQP headers. Callback mới từ bên ngoài có thể tạo trace khác. Việc cài SDK ở backend chưa xác nhận trình duyệt có phát span. | M/TRACING.md, M/test/trace.cjs, M/gateway/default.conf, P/src/modules/payments/payments.service.ts |
| Triển khai | M/compose.yaml định nghĩa bốn backend, bốn PostgreSQL, gateway, RabbitMQ và Jaeger. Cấu hình này chưa bao gồm hai web. Compose gốc vẫn build B cùng hai web và DB riêng của ứng dụng khách. M/scripts/local.cjs có proxy Node riêng. Chưa có căn cứ cho kết luận Nginx kết thúc TLS ở bản microservices, cụm RabbitMQ nhiều nút hay Jaeger lưu bền vững. | docker-compose.yml gốc, M/compose.yaml, M/scripts/local.cjs, M/gateway/Dockerfile, M/TRACING.md |

## 5. Đối chiếu với modular monolith

- **Giữ lại.** Đối chiếu nội dung 122 tệp TS, TSX và CSS dưới `Kiến trúc modular monolith/source/backend/src` với B/src cho kết quả trùng nhau sau khi đọc văn bản. B/src/app.module.ts nạp các mô-đun trong một ứng dụng. Các công nghệ NestJS, TypeORM, PostgreSQL, JWT, Socket.IO, thanh toán và S3 tiếp tục được sử dụng sau khi tách.
- **Chuyển trách nhiệm.** Từ B/src/modules/orders/orders.service.ts và B/src/modules/orders/payments.controller.ts sang O quản lý đơn và P quản lý thu tiền. Thay việc đọc thông tin món trong cùng ứng dụng bằng CatalogClient và bản chụp. Kiểm tra hồ sơ tại Identity thay cho việc mỗi miền cùng đọc bảng người dùng. Dù tệp khóa của O còn thư viện thanh toán, luồng tích hợp cổng thực tế nằm ở P.
- **Bổ sung.** Gateway theo đường dẫn, API nội bộ có khóa, cơ sở dữ liệu riêng, giữ chỗ theo đơn, RabbitMQ, Outbox, phát lại, đối soát khoản thu đến muộn, truy vết và kiểm thử hợp đồng.
- **Frontend.** Hai ứng dụng vẫn dùng các nền tảng ban đầu. Những thay đổi quan sát được tập trung ở A/src/components/features/cashier, U/app/routes/_index.tsx và U/app/lib/customer-api.spec.ts. Cấu hình URL quyết định frontend gọi gateway nào. Không suy ra web đã chạy cùng backend mới chỉ từ việc đường dẫn tương thích.
- **Loại khỏi mô tả hiện trạng.** Một backend dùng một cơ sở dữ liệu cho mọi miền, phòng Socket.IO theo phiên bàn, triển khai Saga hoàn chỉnh, giao dịch phân tán hai pha, hoàn tiền tự động và kết luận tăng hiệu năng đều thiếu căn cứ cho bản mới. Không coi tài liệu kế hoạch cũ là bằng chứng vận hành.

## 6. Nội dung cần đối chiếu ở các chương khác

Chương 1 mục 1.4.3 và chương 3 mục 3.5.4 còn cách gọi kiến trúc mục tiêu. Các mục 3.6.4–3.6.5 dùng tên Menu và Order & Table, tương ứng Catalog và Ordering. Mục 3.7.2 cần phân biệt phòng theo đơn với phòng theo phiên bàn. Các chương này được giữ nguyên. Khi viết chương triển khai, cần xác nhận nhà cung cấp kho ảnh và SMTP, cấu hình máy, bộ dữ liệu và mã phiên bản nếu muốn báo cáo kết quả định lượng. Chưa có bằng chứng cho so sánh giá hạ tầng.

## 7. Gợi ý tra cứu nguồn lý thuyết

- 2.1–2.2 dùng [1], [2], [4], [7], [14], [18], [19], [22], [28]. [3] lưu để phân biệt Saga với Outbox.
- 2.3 dùng [5]–[11], [16], [17], [20], [24]–[29], [32], [34]–[36].
- 2.4 dùng [12]–[15], [21], [23], [30], [31], [33]. [37] mô tả mô-đun Nginx của gateway.
- Các số [1]–[27] giữ theo phiếu trước. Nguồn lý thuyết giải thích cơ chế. Phiên bản và phạm vi sử dụng căn cứ vào bảng 3 của phiếu này.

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

[28] [RabbitMQ – Consumer Acknowledgements and Publisher Confirms](https://www.rabbitmq.com/docs/confirms)

[29] [RabbitMQ – Quorum Queues](https://www.rabbitmq.com/docs/quorum-queues)

[30] [OpenTelemetry – Context Propagation](https://opentelemetry.io/docs/concepts/context-propagation/)

[31] [Jaeger – Architecture](https://www.jaegertracing.io/docs/latest/architecture/)

[32] [PostgreSQL – Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html)

[33] [W3C – Trace Context](https://www.w3.org/TR/trace-context/)

[34] [Stripe – Webhooks](https://docs.stripe.com/webhooks)

[35] [RabbitMQ – Exchanges](https://www.rabbitmq.com/docs/exchanges)

[36] [TanStack Query – Overview](https://tanstack.com/query/latest/docs/framework/react/overview)

[37] [Nginx – ngx_otel_module](https://nginx.org/en/docs/ngx_otel_module.html)
