# Kiểm thử microservice

Chạy từ thư mục gốc repo bằng Bash với k6 (đã thử với 2.4). Giữ thư mục `source/performance-tests/utils` vì bộ mới dùng chung các hàm đăng nhập, kiểm tra phản hồi và cập nhật đơn. Dùng dữ liệu thử riêng. Chạy k6 trên cùng VPS sẽ chia sẻ CPU và RAM với ứng dụng, cần ghi rõ điều kiện này khi so sánh kết quả.

## Chạy thử

```bash
export BASE_URL=https://api.datnrestaurant.duckdns.org
suite=source/performance-test-microservice
bash "$suite/run.sh" smoke
VUS=5 DURATION=30s bash "$suite/run.sh" menu-load
```

Mặc định API là http://localhost:3000. Mỗi lần chạy tạo thư mục riêng dưới `results/`, có run.log và report.html nếu k6 thu đủ mẫu. Kết quả không đưa lên Git. Mã thoát khác 0 khi lỗi kiểm tra hoặc vượt ngưỡng. Xem cả số mẫu và số vòng bị ngắt khi đọc thống kê. Với bài chạy ngắn, P99 không đại diện cho tải dài hạn.

## Tài khoản và dữ liệu

Dùng tài khoản STAFF hoặc OWNER thử nghiệm. Đăng nhập có thể thay phiên hiện tại. Chạy từng lệnh riêng để tránh dùng chung phiên.

```bash
read -rp 'Email: ' AUTH_EMAIL
read -rsp 'Password: ' AUTH_PASSWORD; echo
export AUTH_EMAIL AUTH_PASSWORD
bash "$suite/run.sh" auth-load
REFRESH=yes ITERATIONS=1 bash "$suite/run.sh" auth-load
```

Chế độ refresh đăng nhập và gửi cookie trong cùng một vòng. Dùng HTTPS khi cookie có Secure. Đặt REFRESH_DELAY=905 để chờ 905 giây trước khi gọi refresh. Các bài khác dùng token lấy một lần, nên chạy dưới 15 phút. Bài auth kiểm tra GET /tables, dùng Jaeger để kiểm tra có lời gọi Identity hay không.

Nếu database mới trống, có thể dùng `k6 run source/performance-tests/seed-menu.js` với tài khoản OWNER đã export ở trên. Kiểm tra ID bàn thực tế trước khi chạy. Các lệnh sau **tạo đơn và có thể ghi doanh thu tiền mặt thật** trên máy chủ đích. Không chạy trên dữ liệu kinh doanh.

```bash
export TABLE_IDS=1,2,3   # thay bằng ID các bàn dành riêng cho thử nghiệm
ALLOW_WRITE=yes ITEMS=2 ITERATIONS=3 bash "$suite/run.sh" order-load
ALLOW_WRITE=yes VUS=2 ITERATIONS=6 bash "$suite/run.sh" order-lifecycle
ALLOW_WRITE=yes VUS=10 DURATION=1m bash "$suite/run.sh" mixed-workload
ALLOW_WRITE=yes ITERATIONS=5 bash "$suite/run.sh" payment-propagation
for mode in single same partial disjoint; do
  ALLOW_WRITE=yes CASE=$mode bash "$suite/run.sh" payment-concurrency || break
done
```

- VUS là số người dùng ảo. ITERATIONS là tổng số vòng chia sẻ. DURATION ưu tiên hơn ITERATIONS, có nghỉ 0,5–1,5 giây mỗi vòng. Để tăng dần tải, chạy riêng với VUS=5, 10, 20 và so sánh cùng thời lượng. Dùng ITEMS từ 1 đến 20 món còn phục vụ, mỗi món số lượng 1.
- order-load tạo đơn NEW và để lại đơn. order-lifecycle đo từ lúc tạo đơn qua PREPARING, SERVED đến khi kiểm tra được PAID. Các VU luân phiên qua danh sách bàn.
- mixed-workload luân phiên theo chu kỳ 10 lượt gồm 5 lượt xem món, 2 lượt xem bàn và 3 lượt đặt món, theo dõi tại bếp rồi thanh toán. Đây là tỷ lệ lượt, mỗi lượt có số request khác nhau. Cùng một VU xử lý đơn do nó tạo. Chạy đủ lâu để có đủ cả ba nhóm.
- payment-concurrency gửi hai yêu cầu đồng thời qua http.batch cho một đơn, hai tập giống nhau, giao một phần hoặc tách rời. Chỉ chấp nhận lỗi nghiệp vụ đúng nội dung khi có tranh chấp. Trường hợp giao một phần để lại đơn SERVED ngoài tập thắng. Không tự động thanh toán lại.
- payment-propagation đo checkout_to_observed_paid_ms từ lúc gửi HTTP đến lúc tra cứu thấy PAID, gồm thời gian chờ của API. Nếu API báo đã thu nhưng chưa xác nhận, tiếp tục tra cứu tối đa WAIT_SECONDS (mặc định 10 giây) và vẫn đánh dấu phản hồi tại quầy thất bại. Dùng Jaeger để phân tách thời gian xử lý trong RabbitMQ và Ordering.
- Kiểm tra phản hồi và vòng nghiệp vụ phải đạt 100%, tỷ lệ HTTP lỗi dưới 1%. menu-load có thêm ngưỡng P95 dưới 500 ms. Đây là ngưỡng thực nghiệm có thể thay đổi trong mã.

## Đối chiếu trên máy chạy Docker Compose

Chờ xử lý sự kiện xong. Dùng Python 3.9+ tại repo gốc trên **đúng máy chứa database đích**, thay đường dẫn bằng log vừa tạo. Nếu k6 chạy ở máy khác, chuyển log tương ứng sang máy Compose trước.

```bash
python3 "$suite/check.py" "$suite/results/<thu-muc-lan-chay>/run.log"
```

Script chỉ đọc qua docker compose exec và psql. Chỉ kiểm tra các mã EXPECT_PAID và EXPECT_SERVED trong log, không quét các đơn ngoài lần chạy. Đối chiếu trạng thái, giữ chỗ, số lần thu tiền, số tiền, phương thức, Outbox và mã sự kiện checkout_results. Cần xem cả kết quả k6 vì vòng lỗi trước khi ghi mã đơn có thể thiếu trong log. Chạy sau khi tải kết thúc vì hai database được đọc lần lượt.

Hai thống kê bổ sung lấy chênh lệch giữa created_at của Outbox và published_at hoặc processed_at. Đây là mốc thời gian giao dịch PostgreSQL, chỉ dùng để ước lượng. Không diễn giải là thời lượng truyền RabbitMQ hay thời điểm commit chính xác.

## Phục hồi có giám sát

Chỉ thử trên môi trường cô lập. Script không tự dừng dịch vụ. Mở terminal thứ hai để chủ động dừng và khởi động lại đúng dịch vụ thử nghiệm. Nếu không có gián đoạn thì kết quả không chứng minh khả năng chịu lỗi.

```bash
SERVICE=identity DELAY=20 bash "$suite/run.sh" failure-recovery
SERVICE=rabbitmq DELAY=20 WAIT_SECONDS=90 ALLOW_WRITE=yes bash "$suite/run.sh" failure-recovery
unset AUTH_EMAIL AUTH_PASSWORD TABLE_IDS
```

Chạy riêng từng trường hợp. Khi thấy “Pause test service now”, có DELAY giây để tạo gián đoạn. Với Identity, xác nhận dịch vụ đã dừng lúc truy vấn bàn rồi khởi động lại ngay. Với RabbitMQ, chờ qua thời điểm gửi checkout ít nhất 5 giây để API trả 503 đã ghi nhận khoản thu, sau đó khôi phục broker trước khi hết WAIT_SECONDS. Kiểm tra lại PAID và chạy check.py. Khôi phục dịch vụ kể cả khi bài thử thất bại.

## Tự kiểm tra offline

`python -B source/performance-test-microservice/test_local.py` chạy k6 với HTTP giả lập trên loopback và kiểm tra hàm đối chiếu. Không dùng để lấy số liệu hiệu năng hay chứng minh khóa đồng thời trong PostgreSQL.
