# Giao tiếp giữa các dịch vụ

## Thực đơn

Menu Service (catalog) nhận kết nối Socket.IO qua đường dẫn /socket.io/menu/ trên namespace mặc định. Nginx và gateway local giữ nguyên đường dẫn khi chuyển tiếp. Kênh đơn hàng tiếp tục dùng /socket.io/ và namespace /orders.

Sau khi giao dịch sửa tình trạng hoặc xóa món hoàn tất, Menu phát menu:item-availability-changed với itemId và isRemain. Hai giao diện gộp các thông báo gần nhau trong 80 ms rồi đọc lại dữ liệu qua REST. Khi kết nối lại, giao diện cũng đọc lại thực đơn để lấy các thay đổi trong thời gian mất kết nối. Không dùng thứ tự thông báo để quyết định tình trạng hiện tại của món.

Order & Table vẫn tra cứu trực tiếp Menu khi lập đơn. Thay đổi tình trạng món không sửa dữ liệu của đơn đã ghi nhận. Nếu chạy nhiều tiến trình Menu, cần bổ sung cơ chế chuyển tiếp sự kiện giữa các tiến trình để mọi kết nối đều nhận được thông báo.

## Thanh toán

Payment và Order & Table tiếp tục sử dụng RabbitMQ. Payment ghi kết quả và sự kiện vào cùng giao dịch, sau đó tác vụ Outbox phát sự kiện. Order & Table đối chiếu giữ chỗ và ghi nhận mã sự kiện trong processed_events. Xem [đối soát thanh toán](LATE-PAYMENTS.md).

## Nâng cấp

Sau khi dừng các phiên bản cũ, sao lưu dữ liệu và áp dụng migration 010-direct-menu.sql của từng service trên đúng database catalog và ordering. Docker Compose chạy migration khi khởi tạo volume mới. Script local chạy migration khi chuẩn bị cơ sở dữ liệu. Với volume đã tồn tại, cần chạy migration riêng. Bảng outbox_events của catalog và item_availability của ordering có dữ liệu sẽ được chuyển sang schema legacy_menu. Bảng trống được loại bỏ. Không xóa processed_events hoặc payment_outbox_events. Các hàng đợi RabbitMQ cũ của thực đơn không còn được sử dụng. Kiểm tra các bản ghi tồn trước khi dọn hàng đợi.

## Kiểm thử

Sau khi build, chạy node test/menu-socket.cjs để kiểm tra hai kết nối Socket.IO với giao dịch mô phỏng. Kiểm thử tích hợp dùng môi trường riêng.

    npm run build
    npm test
    node test/setup.cjs
    docker compose --env-file test/.env -f test/compose.yaml up -d --wait
    npm run test:events
    docker compose --env-file test/.env -f test/compose.yaml down
