# CHƯƠNG 4. ĐÁNH GIÁ HIỆN TRẠNG HỆ THỐNG

## Cơ sở và phạm vi đánh giá

Báo cáo được tổng hợp từ tài liệu SRS, tài liệu tiến độ và tài liệu kiến trúc, đồng thời đối chiếu với mã nguồn hiện có. SRS đang ở trạng thái **Draft, chờ stakeholder xem xét và phê duyệt**; do đó, những nội dung nghiệp vụ chưa được xác nhận được nêu rõ là cần làm rõ, không mặc nhiên xem là thiếu sót của sản phẩm. Các quyết định nghiệp vụ đã được chủ dự án xác nhận trong tài liệu kiến trúc được ưu tiên hơn nội dung SRS cũ.

Kết quả kiểm thử được thực hiện trên checkout hiện tại: backend có **8/8 test suites, 98/98 test đạt** và build thành công; Web Admin build thành công; Mobile Web typecheck thành công nhưng test chưa đạt toàn bộ. Đây là bằng chứng kiểm tra ở mức mã nguồn và build, **không phải bằng chứng hệ thống đã nghiệm thu hoặc vận hành ổn định trong production**.

Các căn cứ chính gồm `SRS hệ thống`, `tài liệu tiến độ`, `tài liệu kiến trúc tổng thể` và mã nguồn trong `backend` cùng hai ứng dụng frontend.

## 4.1. Những chức năng đã hoạt động

Trong mục này, “đã hoạt động” được hiểu là chức năng đã có mã nguồn và có bằng chứng build, kiểm thử phù hợp; không đồng nghĩa đã xác nhận vận hành production.

| Tên chức năng | Mô tả | Trạng thái | Nhận xét |
|---|---|---|---|
| Quản lý bàn và gia nhập bàn | Quản lý trạng thái bàn; hỗ trợ gia nhập qua mã bàn hoặc đường dẫn QR. | Đã triển khai; kiểm thử backend liên quan đạt | Có test cho module bàn. Chưa có bằng chứng kiểm thử bằng URL của môi trường triển khai thực tế. |
| Quản lý danh mục và món ăn | Tạo, sửa, xem và xóa mềm danh mục/món; cập nhật tình trạng món. | Đã triển khai; kiểm thử dịch vụ liên quan đạt | Backend có test cho danh mục; frontend Admin có các màn hình danh mục và menu. |
| Tạo và xử lý đơn hàng | Khách tạo đơn; nhân viên xem, cập nhật trạng thái và theo dõi các đơn đang xử lý. | Đã triển khai; kiểm thử backend liên quan đạt | Đây là luồng nghiệp vụ trung tâm. Backend có kiểm thử dịch vụ đơn hàng và build thành công. |
| Realtime trạng thái đơn | Backend phát sự kiện để các giao diện cập nhật trạng thái đơn hàng. | Có triển khai trong mã nguồn | Có tích hợp Socket.IO ở backend và các frontend. Phạm vi đồng bộ, quyền tham gia room và hoạt động trên môi trường thật cần kiểm thử bổ sung. |
| Upload ảnh món | Backend cấp presigned URL để frontend tải ảnh lên object storage. | Đã triển khai; kiểm thử upload liên quan đạt | Đã có test controller/service. Chưa xác nhận cấu hình storage đang dùng trong production. |
| Xác thực và quản lý người dùng | Đăng nhập, hồ sơ, đổi/đặt lại mật khẩu và các thao tác quản lý tài khoản. | Có triển khai; backend build thành công | Chưa có kết quả kiểm thử end-to-end bao quát toàn bộ vòng đời tài khoản và phân quyền. |
| Giao diện quản trị và nhân viên | Dashboard, danh mục, menu, bàn, đơn, nhân viên, bếp và thu ngân. | Web Admin build thành công | Build và TypeScript hoàn tất; điều này xác nhận khả năng biên dịch, chưa xác nhận từng quy trình UI đã được nghiệm thu. |
| Dashboard và báo cáo | Hiển thị các chỉ số doanh thu, món bán chạy và dữ liệu xu hướng. | Có mã nguồn | Chưa có kết quả kiểm thử nghiệp vụ và đối soát số liệu báo cáo với dữ liệu thực tế. |

Kết quả kiểm thử backend cho thấy các bộ kiểm thử hiện có về đơn hàng, bàn, danh mục, upload và một số thành phần dùng chung đều đạt trong lần chạy này. Tuy vậy, kiểm thử đơn vị không thay thế kiểm thử tích hợp với PostgreSQL, dịch vụ email, object storage, cổng thanh toán hoặc kiểm thử tải.

Về mức độ ổn định, backend và Web Admin có cơ sở ban đầu tương đối tốt ở cấp build và test. Chưa có minh chứng đủ để kết luận về độ ổn định khi có nhiều người dùng đồng thời, khi phụ thuộc dịch vụ ngoài hoặc khi triển khai trên hạ tầng thực tế.

## 4.2. Những chức năng đã triển khai nhưng chưa kiểm chứng đầy đủ

| Tên chức năng | Mô tả | Trạng thái | Nhận xét |
|---|---|---|---|
| Đặt món trên Mobile Web | Khách gia nhập bàn, xem menu, tạo giỏ hàng và gửi đơn qua backend. | Có mã nguồn; chưa kiểm thử tích hợp đầy đủ | Typecheck thành công, nhưng test tổng thể chưa đạt; chưa có bằng chứng kiểm thử end-to-end xuyên suốt trên thiết bị và môi trường triển khai. |
| Theo dõi đơn trên Mobile Web | Khách xem đơn đang hoạt động và nhận thay đổi trạng thái qua Socket.IO. | Đã triển khai một phần trong source; cần xác minh runtime | Cần kiểm tra kết nối, reconnect, trạng thái sau reload và tính chính xác của dữ liệu giữa hai frontend. |
| Thanh toán tại quầy và trực tuyến | Source có luồng payment, VNPay và dịch vụ Stripe; tài liệu cho biết VNPay đang gặp lỗi và Stripe là hướng chuyển đổi. | Chưa thể xác nhận hoàn chỉnh | Có mã tích hợp không chứng minh giao dịch thực tế thành công. Đặc biệt, luồng VNPay cần xử lý vấn đề xác minh chữ ký trước khi tin cậy kết quả thanh toán. |
| QR và nhập mã bàn trên môi trường thực tế | QR dẫn đến endpoint join; khách cũng có thể nhập mã để gia nhập bàn. | Có triển khai trong source; chưa xác nhận production | Cần kiểm thử cả hai phương thức với URL thực, trạng thái bàn khác nhau và các trường hợp mã không hợp lệ. |
| Tích hợp email và object storage | Gửi email OTP và tải ảnh qua storage ngoài. | Có tích hợp trong source; cấu hình thực tế chưa xác minh | Chưa có bằng chứng về cấu hình credentials, tính sẵn sàng hoặc khả năng khôi phục khi dịch vụ ngoài lỗi. |

Trong lần chạy kiểm thử Mobile Web, **7/9 test files đạt và 2/9 không đạt; tổng cộng 19 test đạt, 7 test thất bại và 4 test bị bỏ qua**. Các lỗi tập trung ở kiểm thử xử lý đường dẫn điều hướng và một registry sinh tự động tham chiếu đến action không tìm thấy. Kết quả này không tự chứng minh luồng đặt món cốt lõi bị lỗi, nhưng khiến chưa thể công nhận toàn bộ bộ test Mobile Web đã ổn định.

Kế hoạch kiểm thử bổ sung nên gồm: (1) sửa hoặc xác định rõ nguyên nhân các test đang lỗi; (2) kiểm thử tích hợp tạo đơn, cập nhật trạng thái và realtime giữa hai giao diện; (3) kiểm thử thanh toán trên sandbox, bao gồm chữ ký, callback, giao dịch lặp và giao dịch thất bại; (4) kiểm thử QR, nhập mã, bàn đóng và mã không hợp lệ; (5) kiểm thử trên thiết bị di động và xác nhận luồng phục hồi sau mất kết nối.

## 4.3. Những chức năng đang phát triển

Không có bảng tiến độ theo từng tính năng đủ chi tiết để xác định chính xác phần trăm hoàn thành của từng hạng mục. Dựa trên tài liệu và trạng thái source, các công việc dưới đây nên được xem là **đang hoàn thiện hoặc cần xác minh trước khi chốt**:

| Tên chức năng | Mô tả | Trạng thái | Nhận xét |
|---|---|---|---|
| Hoàn thiện phương thức thanh toán | Xử lý sự khác biệt giữa trạng thái VNPay đang lỗi và định hướng dùng Stripe; xác nhận luồng nào là phương thức chính thức. | Chưa có bằng chứng nghiệm thu | Thanh toán ảnh hưởng trực tiếp đến doanh thu và trạng thái đơn nên cần được ưu tiên trước triển khai thật. |
| Kiểm thử tích hợp Mobile Web | Hoàn tất các test lỗi và kiểm thử xuyên suốt các màn hình khách hàng. | Chưa đạt toàn bộ test hiện có | Cần tách lỗi liên quan scaffold/registry khỏi lỗi ảnh hưởng trực tiếp chức năng đặt món. |
| Xác minh dữ liệu phụ trong Mobile Web | Làm rõ vai trò của schema Drizzle và action đọc dữ liệu riêng so với backend NestJS. | Cần xác định phạm vi sử dụng | Hai đường truy cập dữ liệu có thể làm khó bảo trì và gây nhầm lẫn nếu không xác định rõ nguồn dữ liệu chuẩn. |
| Chuẩn bị triển khai | Tài liệu ghi VPS và domain chưa có; cấu hình production cho PostgreSQL, storage và email cần xác minh. | Chưa sẵn sàng triển khai production | Dockerfile hoặc cấu hình deploy chỉ thể hiện khả năng đóng gói, không xác nhận dịch vụ đã được triển khai. |

Nếu các hạng mục trên chưa hoàn thiện, tác động chủ yếu là chưa thể xác nhận tính nhất quán dữ liệu và luồng nghiệp vụ trong điều kiện vận hành thật. Đặc biệt, thanh toán và kiểm soát quyền có thể ảnh hưởng trực tiếp đến tài chính, dữ liệu đơn và độ tin cậy của hệ thống.

## 4.4. Những chức năng chưa thực hiện

Do SRS vẫn đang ở trạng thái chờ phê duyệt, hiện chưa có cơ sở đáng tin cậy để khẳng định một danh sách đầy đủ các chức năng **bắt buộc trong phạm vi dự án nhưng chưa được phát triển**. Vì vậy, báo cáo không xem các hạng mục chưa được xác nhận là thiếu sót chính thức.

Một điểm cần đối chiếu là SRS mô tả Mobile App theo hướng Flutter, trong khi source hiện tại là ứng dụng web mobile sử dụng React Router. Nếu yêu cầu Flutter vẫn còn hiệu lực, ứng dụng native chưa được thể hiện trong source; nếu stakeholder chấp nhận Mobile Web thay thế, đây là khác biệt về nền tảng cần cập nhật vào SRS chứ không mặc nhiên là chức năng nghiệp vụ còn thiếu.

Tài liệu kiến trúc cũng xác định các hạng mục như trả trước, gộp đơn, thanh toán nhiều đơn và thanh toán toàn bộ bàn là **tùy chọn mở rộng**, không thuộc phạm vi bắt buộc hiện tại. Các chức năng này không nên được dùng để trừ điểm mức độ hoàn thành dự án nếu chưa có quyết định thay đổi phạm vi.

Ưu tiên trước mắt là thống nhất SRS, xác nhận nền tảng ứng dụng khách hàng và lập danh sách acceptance criteria đã được stakeholder phê duyệt. Chỉ sau bước này mới nên lập danh mục “chưa thực hiện” chính thức.

## 4.5. Các vấn đề kỹ thuật

| Vấn đề | Nguyên nhân hoặc căn cứ | Mức độ ảnh hưởng | Hướng xử lý đề xuất |
|---|---|---|---|
| TypeORM bật `synchronize: true` | Cấu hình hiện tại cho phép tự đồng bộ schema; chưa xác nhận chiến lược migration production. | Cao: thay đổi cấu trúc dữ liệu có thể gây sai lệch hoặc mất an toàn khi cập nhật môi trường thật. | Xác nhận quy trình migration, kiểm tra schema hiện hữu và tắt đồng bộ tự động trong production sau khi có phương án chuyển đổi. |
| Phân quyền route quản lý người dùng | Tài liệu kiến trúc ghi nhận decorator `OWNER` trong UsersController đang bị comment; route vẫn có xác thực JWT nhưng cần xác nhận cách RolesGuard xử lý khi thiếu metadata role. | Cao: có khả năng quyền thao tác tài khoản rộng hơn dự kiến. | Kiểm tra từng route với ma trận vai trò đã thống nhất; bổ sung kiểm thử quyền truy cập theo vai trò. |
| Xác minh thanh toán VNPay | Source được ghi nhận có phần xác minh chữ ký IPN bị comment và thứ tự xử lý return cần rà soát. | Cao: trạng thái đơn có thể không được xác nhận an toàn nếu dựa vào callback chưa xác thực đúng thứ tự. | Chỉ cập nhật thanh toán sau khi xác minh chữ ký và tính hợp lệ giao dịch; kiểm thử callback lặp, sai chữ ký và replay trên sandbox. |
| Quyền truy cập room realtime | Client gửi tracking code để tham gia room; tài liệu chưa tìm thấy bước xác thực hoặc kiểm tra quyền sở hữu đơn tại handler. | Trung bình đến cao: có thể lộ thông tin trạng thái đơn nếu tracking code không được bảo vệ phù hợp. | Đánh giá tracking code như thông tin cấp quyền; giới hạn tần suất và dữ liệu phát ra, đồng thời kiểm thử các trường hợp truy cập trái phép. |
| Log thông tin nhạy cảm | Tài liệu ghi nhận script seed có thể ghi `SEED_ADMIN_PASSWORD` ra stdout. | Cao nếu log được lưu hoặc chia sẻ; chưa có bằng chứng đã xảy ra lộ lọt. | Loại bỏ việc in mật khẩu; rà soát quyền truy cập và lưu giữ log, đồng thời luân chuyển secret nếu từng bị ghi vào log thực tế. |
| Dữ liệu Drizzle và nguồn backend | Mobile Web có schema/action dữ liệu riêng, trong khi luồng nghiệp vụ khách hàng chính gọi backend NestJS. | Trung bình: có nguy cơ phát sinh hai nguồn dữ liệu và tăng độ phức tạp vận hành. | Xác nhận action nào thật sự được dùng và DB nào được kết nối; xác định backend NestJS là nguồn dữ liệu nghiệp vụ chuẩn nếu phù hợp thiết kế. |
| Bộ lọc món hết hàng | Tài liệu ghi nhận truy vấn menu khách chưa lọc `isRemain`, trong khi frontend có gửi điều kiện lọc liên quan. | Trung bình: menu có thể hiển thị món không đúng tình trạng kinh doanh mong muốn. | Thống nhất quy tắc hiển thị món hết hàng và kiểm thử response API cùng hành vi giao diện. |
| Thiếu kiểm chứng hiệu năng | Chưa có kết quả load test hoặc đo độ trễ khi truy vấn, realtime và báo cáo. | Chưa xác định; có thể tăng khi dữ liệu và số kết nối đồng thời tăng. | Đo thời gian phản hồi, tải database và khả năng chịu kết nối; tối ưu truy vấn/phân trang theo kết quả đo. |

Ngoài ra, Web Admin chưa khai báo test script trong package; do đó, việc build thành công chưa thay thế kiểm thử giao diện và luồng sử dụng. Các hạn chế này cần được xử lý theo thứ tự ưu tiên, không nên xem tất cả đều đã gây ra sự cố thực tế.

## 4.6. Các vấn đề nghiệp vụ cần xác minh

| Nội dung cần xác minh | Hiện trạng và nguyên nhân | Tác động nếu chưa thống nhất | Hướng xử lý |
|---|---|---|---|
| SRS và phạm vi dự án | SRS còn Draft; tiêu đề/tài liệu tiến độ có cách gọi microservices, trong khi kiến trúc source hiện được mô tả là NestJS modular monolith. | Tài liệu bảo vệ đồ án có thể mô tả sai nền tảng hoặc cam kết ngoài phạm vi. | Phê duyệt phiên bản SRS mới, thống nhất thuật ngữ kiến trúc và cập nhật phạm vi các ứng dụng. |
| Nền tảng ứng dụng khách hàng | SRS cũ đề cập Flutter; source hiện có Mobile Web. | Không rõ đây là thay đổi được chấp thuận hay yêu cầu chưa hoàn thành. | Xác nhận bằng quyết định phạm vi có lưu vết; nêu rõ ứng dụng web thay thế hay có kế hoạch xây ứng dụng native riêng. |
| Quy tắc thanh toán | Quyết định của chủ dự án xác nhận thanh toán sau khi món được phục vụ, theo từng đơn; một số API/giao diện có tên gọi liên quan thanh toán theo bàn/đơn. | Có thể xảy ra khác biệt giữa quy tắc nghiệp vụ, giao diện và API. | Đối chiếu luồng thu ngân, trạng thái hợp lệ trước thanh toán và phạm vi giao dịch với chủ dự án. |
| Quy trình hủy đơn | Chủ dự án xác nhận cần lý do hủy và không được hủy đơn đã thanh toán; cần bảo đảm các bước thực tế nhất quán. | Dữ liệu hủy thiếu lý do hoặc trạng thái đơn bị chuyển sai có thể ảnh hưởng đối soát. | Xác nhận vai trò được hủy, trạng thái được phép hủy và quy trình khi khách rời bàn còn đơn chưa thanh toán. |
| Món hết hàng và xóa mềm | Yêu cầu xóa mềm được xác nhận; cách hiển thị món hết hàng cần làm rõ thêm. | Có thể ảnh hưởng lịch sử đơn, menu khách hàng và khả năng đối soát. | Chốt quy tắc ẩn/hiện món hết hàng; kiểm tra lưu snapshot giá và hiển thị lịch sử món đã xóa mềm. |
| Cấu hình dịch vụ ngoài | Tình trạng thực tế của VNPay, Stripe, email SMTP, storage và database production chưa được xác nhận đầy đủ. | Không thể kết luận các quy trình phụ thuộc dịch vụ đã hoạt động trong môi trường mục tiêu. | Lập checklist cấu hình môi trường, kiểm thử sandbox/staging và xác nhận người phụ trách từng tích hợp. |

## 4.7. Đánh giá chung về mức độ hoàn thiện

| Tiêu chí | Đánh giá hiện trạng |
|---|---|
| Chức năng | **Khá:** các luồng chính như quản lý bàn, menu, đơn hàng, giao diện bếp/thu ngân và báo cáo đã có trong source. Một số quy trình quan trọng, đặc biệt là thanh toán, cần kiểm chứng thêm. |
| Hiệu năng | **Chưa đủ dữ liệu đánh giá:** chưa có load test hoặc số liệu runtime để xác định khả năng chịu tải. |
| Bảo mật | **Cần ưu tiên rà soát:** có các điểm cần xác minh về phân quyền quản lý người dùng, callback thanh toán, room realtime và log secret. |
| Trải nghiệm người dùng | **Có nền tảng giao diện:** Web Admin build thành công và Mobile Web có luồng khách hàng; chưa có kết quả usability test hoặc nghiệm thu trên thiết bị thực tế. |
| Khả năng triển khai thực tế | **Chưa sẵn sàng production:** tài liệu ghi VPS và domain chưa có; trạng thái database và các dịch vụ ngoài cần xác minh. |

### Ước lượng tỷ lệ hoàn thành

Ước lượng mức hoàn thành chức năng hiện tại là **khoảng 70%**. Đây là đánh giá định tính dựa trên việc các luồng nghiệp vụ cốt lõi đã có trong source, kết quả backend test/build và Web Admin build; tỷ lệ này **không phải số liệu tiến độ chính thức** vì SRS chưa được phê duyệt, chưa có trọng số cho từng yêu cầu và kiểm thử Mobile Web còn lỗi.

Mức độ sẵn sàng triển khai thực tế thấp hơn mức hoàn thành chức năng. Hệ thống phù hợp để tiếp tục kiểm thử trong môi trường phát triển hoặc staging có kiểm soát, nhưng **chưa đủ căn cứ khuyến nghị triển khai production** trước khi hoàn thiện xác minh thanh toán, quyền truy cập, cấu hình hạ tầng và kiểm thử xuyên suốt.

Ưu điểm của hệ thống là có phân chia module nghiệp vụ, các frontend riêng cho nhân viên và khách hàng, có kiểm thử backend và hỗ trợ cập nhật realtime. Hạn chế chính là yêu cầu chưa được phê duyệt đầy đủ, thanh toán chưa được xác nhận vận hành, một số rủi ro kỹ thuật có ảnh hưởng cao và thiếu kiểm chứng hiệu năng/production.

**Kết luận:** hệ thống đã đạt mức hình thành sản phẩm có các chức năng cốt lõi và có thể tiếp tục hoàn thiện, nhưng chưa đạt mức nghiệm thu vận hành thực tế. Định hướng ưu tiên là chốt SRS, xử lý rủi ro thanh toán và phân quyền, làm sạch các test Mobile Web, sau đó thực hiện kiểm thử tích hợp và triển khai staging trước khi đánh giá production.