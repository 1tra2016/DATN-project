# PHỤ LỤC. KẾT QUẢ KIỂM THỬ ĐÃ SỬ DỤNG

## 1. Mục đích và phạm vi

Phụ lục này ghi lại các lệnh build, typecheck và test đã chạy trên checkout hiện tại để làm căn cứ cho **Chương 4. Đánh giá hiện trạng hệ thống**.

Kết quả phản ánh trạng thái kiểm tra tại ngày **08/12/2026**. Đây là kiểm tra ở mức mã nguồn và môi trường phát triển; không phải kết quả nghiệm thu production, kiểm thử tải hay xác nhận các dịch vụ bên ngoài đang hoạt động thực tế.

Không có thông tin bí mật như mật khẩu, token hoặc giá trị cấu hình môi trường được đưa vào phụ lục.

## 2. Tổng hợp kết quả

| Thành phần | Lệnh đã chạy | Kết quả | Ý nghĩa |
|---|---|---|---|
| Backend tests | `npm test -- --runInBand` tại `source\backend` | **Đạt:** 8/8 test suites; 98/98 tests; exit code 0. | Các test backend hiện có chạy đạt; không chứng minh đã kiểm thử tích hợp với mọi dịch vụ ngoài hoặc production. |
| Backend build | `npm run build` tại `source\backend` | **Đạt:** Nest build và `tsc-alias`; exit code 0. | Backend biên dịch thành công trong môi trường hiện tại. |
| Web Admin build | `npm run build` tại `source\frontend\admin-web` | **Đạt:** Next.js production build và TypeScript; exit code 0. | Các route được build; chưa xác nhận tương tác giao diện hoặc quy trình nghiệp vụ đã được nghiệm thu. |
| Mobile Web typecheck | `.\node_modules\.bin\agent-native.cmd typecheck` tại `source\frontend\user-mobile-web` | **Đạt:** exit code 0. | Typecheck hoàn tất; không thay thế kiểm thử hành vi. |
| Mobile Web tests | `.\node_modules\.bin\vitest.cmd --run --passWithNoTests` tại `source\frontend\user-mobile-web` | **Chưa đạt:** 7/9 test files đạt, 2/9 không đạt; 19 tests đạt, 7 thất bại, 4 bị bỏ qua. | Bộ test hiện có chưa xanh hoàn toàn; chi tiết ở mục 4. |

## 3. Các test backend có trong lần chạy

Backend được kiểm thử bằng Jest với tùy chọn `--runInBand`. Tổng kết từ lần chạy là **8 test suites đạt, 98 tests đạt**. Các tệp test được phát hiện trong source:

- `source\backend\src\modules\orders\orders.service.spec.ts`
- `source\backend\src\modules\tables\table.service.spec.ts`
- `source\backend\src\modules\tables\table.controller.spec.ts`
- `source\backend\src\modules\categories\categories.service.spec.ts`
- `source\backend\src\modules\uploads\uploads.service.spec.ts`
- `source\backend\src\modules\uploads\uploads.controller.spec.ts`
- `source\backend\src\common\utils\cors.util.spec.ts`
- `source\backend\src\app.controller.spec.ts`

Kết quả test cho thấy các kiểm thử hiện có của những module trên đều đạt trong lần chạy. Log tổng hợp không cung cấp số lượng test riêng theo từng tệp, do đó phụ lục không phân bổ số test theo module.

### Các lệnh backend đã sử dụng

```powershell
Set-Location 'C:\DANT\source\backend'
npm test -- --runInBand

Set-Location 'C:\DANT\source\backend'
npm run build
```

## 4. Chi tiết test Mobile Web chưa đạt

| Nhóm lỗi | Kết quả quan sát được | Đánh giá |
|---|---|---|
| `tests/use-navigation-state.spec.ts` | 7 test thất bại. Một số hàm điều hướng được kỳ vọng không phải là function; một số kết quả chuẩn hóa đường dẫn không khớp giá trị kỳ vọng trong test. | Cần đối chiếu implementation, test và cấu hình route. Kết quả hiện tại chưa đủ để kết luận lỗi này làm hỏng luồng đặt món chính. |
| `server/mcp-provider-schemas.spec.ts` | Test suite lỗi vì không tìm thấy module `actions/create-customer-payment` được import từ `.generated/actions-registry.ts`; trong suite có test bị bỏ qua. | Cần kiểm tra tính đồng bộ giữa generated registry và source action. |
| Tổng hợp | 2 test files không đạt; 7 tests thất bại, 19 đạt và 4 bị bỏ qua. | Không nên mô tả bộ test Mobile Web là đạt toàn bộ cho đến khi xử lý hoặc giải thích có căn cứ các lỗi. |

Các lỗi được ghi nhận từ output lần chạy; chưa có thay đổi mã nguồn hoặc test nào được thực hiện trong quá trình lập phụ lục.

### Các lệnh Mobile Web đã sử dụng

```powershell
Set-Location 'C:\DANT\source\frontend\user-mobile-web'
.\node_modules\.bin\agent-native.cmd typecheck

Set-Location 'C:\DANT\source\frontend\user-mobile-web'
.\node_modules\.bin\vitest.cmd --run --passWithNoTests
```

## 5. Các lệnh Web Admin đã sử dụng

```powershell
Set-Location 'C:\DANT\source\frontend\admin-web'
npm run build
```

Build hoàn thành thành công, bao gồm bước TypeScript. Kết quả build không thay thế kiểm thử tương tác trên trình duyệt, kiểm thử phân quyền hay nghiệm thu người dùng.

## 6. Kiểm thử đề xuất tiếp theo — chưa thực hiện

Các kịch bản dưới đây là đề xuất cho vòng kiểm thử bổ sung, không phải kết quả đã chạy.

| Ưu tiên | Kịch bản kiểm thử đề xuất | Tiêu chí đạt |
|---|---|---|
| P0 | Kiểm thử thanh toán trên sandbox: chữ ký hợp lệ/không hợp lệ, callback lặp, giao dịch thất bại và đơn không đủ điều kiện thanh toán. | Chỉ giao dịch đã xác minh mới cập nhật trạng thái thanh toán; callback lặp không làm phát sinh cập nhật sai. |
| P0 | Kiểm thử phân quyền các endpoint quản lý người dùng bằng vai trò `OWNER` và `STAFF`. | Người dùng không đủ quyền không thể thực hiện thao tác chỉ dành cho `OWNER`; phản hồi lỗi đúng quy định. |
| P1 | Kiểm thử đầu-cuối: khách gia nhập bàn, xem menu, tạo đơn; nhân viên xử lý; khách nhận cập nhật realtime. | Trạng thái và dữ liệu đơn nhất quán giữa Mobile Web, backend và Web Admin. |
| P1 | Kiểm thử QR và mã bàn với bàn khả dụng, đang sử dụng, đã đóng và mã không hợp lệ. | Kết quả gia nhập hoặc thông báo lỗi phù hợp với quy tắc nghiệp vụ đã duyệt. |
| P1 | Kiểm thử room tracking với tracking code hợp lệ/không hợp lệ và rà soát dữ liệu được phát. | Chỉ trả về dữ liệu cần thiết cho luồng theo dõi đã được xác định. |
| P2 | Kiểm thử tải API, báo cáo và kết nối Socket.IO; đo thời gian phản hồi. | Ngưỡng tải và độ trễ được thống nhất trước, sau đó đối chiếu với số liệu thực đo. |
| P2 | Kiểm thử trên thiết bị di động, gồm mất mạng, reconnect và reload trang. | Quy trình có thể tiếp tục hoặc phục hồi theo chính sách lưu trạng thái đã thống nhất. |

## 7. Kết luận

Backend có bằng chứng test và build đạt; Web Admin build đạt; Mobile Web typecheck đạt nhưng bộ test có lỗi cần xử lý. Chưa có bằng chứng về load test, kiểm thử đầy đủ các tích hợp ngoài, nghiệm thu người dùng hoặc triển khai production thành công. Vì vậy, kết quả này hỗ trợ đánh giá mức độ hoàn thiện nhưng chưa đủ để kết luận hệ thống sẵn sàng vận hành chính thức.
