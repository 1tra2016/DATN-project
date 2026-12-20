HƯỚNG DẪN TRUY CẬP VÀ SỬ DỤNG HỆ THỐNG

Hệ thống gồm hai ứng dụng: ứng dụng quản trị dành cho Owner/Staff và ứng dụng khách dành cho khách hàng tại bàn. CÓ thể truy cập ứng dụng quản trị bằng tài khoản demo bên dưới. Khách hàng không cần đăng nhập; chỉ cần mở mã QR hoặc nhập mã bàn để xem thực đơn và đặt món. Các giao dịch thanh toán trong buổi demo sử dụng tài khoản sandbox và không phát sinh giao dịch thật.
```
1. Thông tin truy cập
2. Tài khoản demo
3. Hướng dẫn sử dụng phân hệ Bếp
4. Hướng dẫn sử dụng phân hệ Thu ngân
5. Hướng dẫn khách đặt món
7. Hướng dẫn thanh toán sandbox
```

## 1. Thông tin truy cập

| Thành phần | Địa chỉ truy cập |
|---|---|
| Ứng dụng quản trị | `https://admin.datnrestaurant.duckdns.org/login` |
| Ứng dụng khách | `https://datnrestaurant.duckdns.org/?tableId=0e375ec1-a74a-4619-abc5-08f9cb70caf6` |
| QR/mã bàn | Mã bàn được tạo từ trang “Bàn & mã QR” |
| Thời gian cập nhật | 12/12/2016 |

## 2. Tài khoản demo

| Vai trò | Email | Mật khẩu | Mục đích |
|---|---|---|---|
| Owner | `owner@restaurant.com` | `Owner@123` | Quản lý toàn bộ hệ thống |
| Staff | `duongvantra2004@gmail.com` | `Test@123` | Xử lý trạng thái đơn |

Thực tế có thể đăng nhập vai trò Owner và chọn "vào màn hình nhân viên" (ở góc phía trên ban trái màn hình)
Khách hàng không cần đăng nhập. Ứng dụng khách được sử dụng theo chế độ khách.

## 3. Hướng dẫn sử dụng phân hệ Bếp

chọn **vào màn hình nhân viên** ở góc phía trên ban trái màn hình sau đó chọn **Bếp**.

Các thao tác chính:

1. Theo dõi đơn mới.
2. Chọn đơn cần chế biến.
3. Sau khi hoàn tất món, chuyển sang `SERVED`.
4. Nếu cần hủy đơn, nhập lý do hủy và gửi yêu cầu.
5. Nhận thông báo nếu có đơn bị hủy

Trình tự trạng thái cơ bản:

```text
NEW → PREPARING → SERVED → PAID
```

Lưu ý:

- Đơn đã thanh toán không được hủy.
- Trạng thái được cập nhật theo thời gian thực.

## 4. Hướng dẫn sử dụng phân hệ Thu ngân

chọn **vào màn hình nhân viên** ở góc phía trên ban trái màn hình sau đó chọn **Thu ngân**.

Các thao tác chính:

1. Xem các đơn đang phục vụ.
2. Chọn đơn cần thanh toán.
3. Chọn phương thức:
   - Tiền mặt.
   - VNPay.
   - Stripe.
4. Xác nhận thanh toán.
5. Kiểm tra trạng thái đơn chuyển thành `PAID`.
6. Kiểm tra bàn được giải phóng khi tất cả đơn đã kết thúc.

Đối với thao tác thanh toán nhiều bàn cùng lúc:
1. Chọn **danh sách bàn**
2. Chọn bàn cần thanh toán
3. Chọn từng đơn có trạng thái *Đã phục vụ* hoặc *Thanh toán toàn bộ bàn* khi tất cả đơn đều ở trạng thái *Đã phục vụ*

## 5. Hướng dẫn khách đặt món

Ứng dụng khách không yêu cầu đăng nhập.

### Cách vào bàn

Khách có thể:

- Mở đường dẫn QR do nhà hàng cung cấp.
- Hoặc chọn **Nhập mã bàn** và nhập mã bàn trên QR.

Sau khi mã bàn được xác thực, ứng dụng chuyển sang màn hình thực đơn.

### Xem thực đơn

Khách có thể:

- Tìm món theo tên.
- Lọc theo danh mục.
- Xem giá và mô tả món.
- Nhận biết món đang hết hàng.

### Tạo giỏ hàng

Khách có thể:

- Thêm món vào giỏ.
- Tăng hoặc giảm số lượng.
- Nhập ghi chú cho từng món.
- Xem tổng tiền trước khi gửi đơn.

### Gửi đơn

Sau khi chọn **Gửi đơn**:

- Đơn được tạo với trạng thái `NEW`.
- Khách nhận mã theo dõi đơn.
- Màn hình chuyển sang phần theo dõi trạng thái.

### Theo dõi đơn

Khách có thể xem:

- `NEW`: đơn mới được gửi.
- `PREPARING`: đơn đang được bếp chuẩn bị.
- `SERVED`: món đã được phục vụ.
- `PAID`: đơn đã thanh toán.
- `CANCEL`: đơn đã bị hủy.

Khi bếp hoặc thu ngân cập nhật trạng thái, khách nhận cập nhật và thông trực tiếp nếu kết nối realtime còn hoạt động.

### Xem các đơn đã gọi

Nếu bàn đang có đơn chưa thanh toán, khách có thể mở danh sách đơn của bàn để:

- Xem các đơn đã gửi.
- Theo dõi từng đơn.
- Chọn các đơn đã `SERVED` để thanh toán online.

## 6. Hướng dẫn thanh toán sandbox

### VNPay sandbox

Ghi riêng:

• Ngân hàng: NCB
• Số thẻ: 9704198526191432198
• Tên chủ thẻ: NGUYEN VAN A
• Ngày phát hành: 07/15
• Mã OTP: 123456

Sau khi thanh toán:

- Quay lại ứng dụng.
- Kiểm tra trạng thái đơn chuyển thành `PAID`.
- Kiểm tra bàn được giải phóng nếu không còn đơn đang hoạt động.

### Stripe sandbox

Có thể sử dụng thẻ test:

```text
Số thẻ: 4242 4242 4242 4242
Ngày hết hạn: 12/34
CVC: 123
```

Sau khi thanh toán:

- Trang Stripe chuyển về ứng dụng.
- Hệ thống xác minh giao dịch.
- Đơn chuyển sang `PAID`.