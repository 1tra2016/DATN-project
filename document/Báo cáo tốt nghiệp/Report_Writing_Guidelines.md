# Report Writing Guidelines — Quy chuẩn viết báo cáo đồ án tốt nghiệp

Phiên bản 1.0 | 22/12/2026 | Tài liệu hướng dẫn nội bộ dự án

**Đề tài:** PHÂN TÍCH, THIẾT KẾ VÀ XÂY DỰNG HỆ THỐNG QUẢN LÝ VÒNG ĐỜI ĐƠN HÀNG CHO NHÀ HÀNG SỬ DỤNG KIẾN TRÚC MICROSERVICES.

## 1. Mục đích và nguyên tắc áp dụng

Tài liệu này quy định cách viết, biên tập và trình bày báo cáo đồ án tốt nghiệp chính thức, không phải báo cáo tiến độ. Sử dụng cùng `Project Memory.md` (quyết định và hiện trạng dự án) và `Knowledge Transfer Document.md` (bối cảnh bàn giao). Không coi các tài liệu bàn giao lịch sử là bằng chứng triển khai mới nhất.

Ưu tiên quy định chính thức của trường/khoa và hướng dẫn của giảng viên hướng dẫn khi có khác biệt. Các quy tắc hình thức dưới đây được kế thừa từ hướng dẫn TTTN do sinh viên cung cấp; chưa được xác minh độc lập với hướng dẫn ĐAKLTN. Các quy tắc biên tập còn lại là quy ước nội bộ đề xuất áp dụng thống nhất.

## 2. Hình thức trình bày

| Thành phần | Quy chuẩn áp dụng |
|---|---|
| Khổ giấy | A4 (210 × 297 mm), in một mặt |
| Phông chữ nội dung | Times New Roman, 13 pt, Unicode |
| Khoảng cách ký tự | Bình thường, không nén hoặc kéo giãn |
| Giãn dòng | 1,5 lines |
| Lề trên / dưới | 2,5 cm / 2,5 cm |
| Lề trái / phải | 3,5 cm / 2,5 cm |
| Số trang | Giữa phía trên trang; Mở đầu đến hết Kết luận dùng chữ số Ả Rập; các phần còn lại dùng chữ số La Mã thường theo hướng dẫn tham chiếu |
| Mục và tiểu mục | Tối đa bốn cấp số, ví dụ 3.2.1.1; cấp đầu là số chương |
| Bảng, hình, đồ thị | Có số, tên, đơn vị nếu có, nguồn; tên và đơn vị phía trên, nguồn phía dưới theo hướng dẫn được cung cấp |
| Trang ngang | Đầu bảng hướng về lề trái của trang theo hướng dẫn tham chiếu |
| Bìa | Bìa và bìa phụ theo mẫu chính thức; hình thức đóng bìa cần đối chiếu quy định ĐAKLTN |
| Dung lượng | Theo quy định ĐAKLTN; không áp dụng mặc định giới hạn 30–40 trang của TTTN |

Dùng Styles của Word cho tiêu đề, nội dung và chú thích; tạo mục lục, danh mục hình/bảng và tham chiếu chéo tự động. Dùng section break để quản lý số trang và trang ngang. Không tự đặt cỡ chữ tiêu đề, khoảng cách đoạn, cách đánh số công thức hoặc ngoại lệ số trang bìa thành quy định bắt buộc của trường khi chưa có mẫu chính thức. Giữ các yếu tố này nhất quán theo mẫu được duyệt. Không dùng màu sắc trang trí, đường viền hoặc định dạng gây phân tán nội dung.

## 3. Văn phong học thuật

- Viết tiếng Việt chuẩn, khách quan, rõ ràng, mạch lạc, đúng chính tả; ưu tiên câu có chủ thể, hành động và kết quả cụ thể.
- Dùng “hệ thống”, “đề tài”, “nghiên cứu”, “quá trình thực hiện” thay cho “mình”, “em”, “chúng ta”, trừ lời cảm ơn hoặc phần có quy định riêng.
- Ưu tiên đoạn văn liên kết logic; chỉ dùng danh sách khi liệt kê yêu cầu, bước thực hiện, tiêu chí hoặc thành phần thực sự cần tách biệt. Dùng bảng khi cần đối chiếu nhiều thuộc tính.
- Mỗi đoạn tập trung một ý chính. Trình tự phù hợp: vấn đề → giải pháp → cách thực hiện → kết quả hoặc giới hạn. Không ép mọi đoạn phải theo cùng khuôn.
- Không lạm dụng in đậm, in nghiêng, chữ hoa, dấu ngoặc hoặc dấu chấm than. Không đưa emoji, lời đối thoại, lời dẫn kiểu chatbot vào bản báo cáo.
- Tránh câu quảng cáo hoặc nhận định tuyệt đối như “tối ưu hoàn toàn”, “bảo mật tuyệt đối”, “đáp ứng mọi quy mô”, “vượt trội”, “đảm bảo 100%” nếu thiếu bằng chứng.
- Loại bỏ câu dẫn chung chung, nội dung lặp và các đoạn kết luận không bổ sung thông tin. Không kéo dài báo cáo bằng định nghĩa công nghệ không phục vụ đề tài.
- Dùng thì và cách diễn đạt phù hợp: “đã triển khai” cho hiện trạng có bằng chứng; “được đề xuất” cho thiết kế; “dự kiến” cho kế hoạch. Không biến kế hoạch thành thành tựu.

Ví dụ không phù hợp: “Microservices là kiến trúc vô cùng hiện đại giúp hệ thống hoạt động tối ưu và dễ dàng mở rộng.”

Ví dụ phù hợp: “Kiến trúc microservices được lựa chọn nhằm phân tách các miền nghiệp vụ và hỗ trợ triển khai độc lập. Khả năng cải thiện hiệu năng cần được đánh giá thông qua kiểm thử trên các phiên bản triển khai tương ứng.”

## 4. Thuật ngữ và quy ước viết

| Nhóm | Cách viết thống nhất |
|---|---|
| Kiến trúc và kỹ thuật | client–server, modular monolith, microservices, backend, frontend, dependency injection, database per service, message broker, API gateway |
| Ứng dụng | web admin, web user mobile; ưu tiên “ứng dụng quản trị nhà hàng”, “ứng dụng dành cho khách hàng” trong thuyết minh |
| Phân hệ | phân hệ quản trị, phân hệ bếp, phân hệ thu ngân |
| Nghiệp vụ | vòng đời đơn hàng, đơn hàng đang hoạt động, yêu cầu hủy đơn, thanh toán, giao tiếp thời gian thực |
| Công nghệ | React, Next.js, NestJS, Node.js, TypeScript, PostgreSQL, TypeORM, Vite, Tailwind CSS, Socket.IO, Auth.js, Swagger, OpenAPI, VNPay, Stripe, Amazon EC2, Docker, Nginx, k6 |
| Từ viết tắt | REST API, JWT, RBAC, HTTP, JSON, UUID, ERD, UML, SMTP, QR, CPU, RAM |
| Định danh nghiệp vụ | NEW, PREPARING, SERVED, PAID, CANCEL; AVAILABLE, OCCUPIED, CLOSED; OWNER, STAFF |
| Tên dịch vụ | Giữ đúng định danh đã chốt trong kiến trúc hiện hành, ví dụ Order & Table Service |

- Viết chữ thường các thuật ngữ thông dụng trong câu, trừ đầu câu, tiêu đề theo mẫu và tên riêng. Viết “chương 2”, “hình 3.1”, “bảng 4.2” trong câu.
- Giải thích từ viết tắt hoặc thuật ngữ chuyên ngành ở lần xuất hiện đầu tiên khi cần; không lặp giải thích. Dùng tiếng Việt nếu có cách diễn đạt chính xác; không dịch tùy tiện tên công nghệ, API, enum hoặc định danh mã nguồn.
- Phân biệt trạng thái đơn hàng, trạng thái yêu cầu hủy, trạng thái giao dịch thanh toán và trạng thái bàn. Không tự thêm enum hoặc role chưa được xác nhận.
- Phân biệt request HTTP, iteration, đơn hàng và giao dịch thanh toán. Không dùng các khái niệm này thay thế nhau.
- Trong văn bản tiếng Việt, ưu tiên 57.512 yêu cầu, 259,97 ms, 95,51%, 29.000 đồng; trong mã nguồn, JSON và dữ liệu máy đọc giữ định dạng gốc. Ghi rõ đơn vị và độ chính xác hợp lý; không thay đổi giá trị khi làm tròn.

## 5. Tổ chức nội dung báo cáo chính thức

Dàn ý dưới đây là định hướng biên tập, không thay thế mẫu trường hoặc bố cục đã được GVHD duyệt.

| Phần | Trọng tâm | Tránh |
|---|---|---|
| Mở đầu / tổng quan | Lý do, mục tiêu, phạm vi, phương pháp và đóng góp | Kể tiến độ cá nhân, mở rộng phạm vi tùy ý |
| Cơ sở lý thuyết và công nghệ | Khái niệm cần thiết để giải thích lựa chọn kỹ thuật | Sao chép tài liệu hướng dẫn, liệt kê thư viện dài dòng |
| Phân tích và thiết kế | Yêu cầu, tác nhân, quy tắc nghiệp vụ, mô hình dữ liệu, kiến trúc | Trộn hiện trạng và thiết kế mục tiêu |
| Xây dựng và triển khai | Cách hiện thực hóa thiết kế, quá trình chuyển đổi, giao diện, tích hợp và môi trường triển khai | Lặp toàn bộ use case hoặc mô tả chức năng đã nêu |
| Kiểm thử và đánh giá | Phương pháp, điều kiện, kết quả, phân tích, hạn chế | Chỉ liệt kê số liệu hoặc khẳng định vượt trội không có đối chứng |
| Kết luận và hướng phát triển | Đối chiếu mục tiêu với kết quả, giới hạn, hướng tiếp tục | Đưa kết quả mới chưa trình bày hoặc lặp toàn bộ báo cáo |

Mỗi chương có mục tiêu riêng; dùng tham chiếu chéo thay vì sao chép nội dung. Chỉ thêm mở đầu/kết luận chương nếu giúp định hướng hoặc tổng hợp, hoặc mẫu trường yêu cầu. Không chia quá nhiều tiểu mục ngắn. Duy trì chuỗi truy vết: yêu cầu → thiết kế → hiện thực → kiểm thử → đánh giá. Báo cáo chính thức phản ánh phiên bản cuối và quá trình nghiên cứu, không bê nguyên bố cục báo cáo tiến độ.

## 6. Quy chuẩn thuyết minh nghiệp vụ và biểu đồ

### 6.1. Yêu cầu và use case

Nêu tác nhân, mục tiêu, điều kiện, luồng chính, ngoại lệ và kết quả theo mức chi tiết cần thiết. Phân biệt yêu cầu chức năng và phi chức năng; yêu cầu đo được cần tiêu chí kiểm chứng. Không định nghĩa lại use case hoặc kể tên toàn bộ các đường nối trên hình. Không thêm tác nhân hoặc chức năng ngoài phạm vi đã chốt.

### 6.2. Biểu đồ hoạt động, trạng thái và tuần tự

Tập trung vào quy tắc nghiệp vụ, điều kiện rẽ nhánh, xử lý lỗi, trách nhiệm thành phần và tính nhất quán dữ liệu. Không diễn giải từng mũi tên. Với vòng đời đơn hàng, làm rõ điều kiện chuyển trạng thái, trạng thái kết thúc, thanh toán thành công, yêu cầu hủy và điều kiện giải phóng bàn. Kiểm tra biểu đồ với mã nguồn và quyết định mới nhất; không tự coi đề xuất khóa đơn khi chờ duyệt hủy là đã triển khai.

### 6.3. ERD và mô hình dữ liệu

Giải thích thực thể quan trọng, quan hệ, ràng buộc, dữ liệu lịch sử, quyền sở hữu dữ liệu và lý do thiết kế. Không đọc lại toàn bộ tên cột đã có trên hình. Phân biệt ERD logic, schema vật lý và mô hình mục tiêu; không vẽ FK vật lý xuyên database nếu kiến trúc không hỗ trợ. Đối chiếu mô hình thanh toán nhiều đơn, trạng thái và ràng buộc với schema hiện hành.

### 6.4. Kiến trúc hệ thống

Giải thích ranh giới miền nghiệp vụ, trách nhiệm, luồng giao tiếp, quyền sở hữu dữ liệu, lựa chọn đồng bộ/bất đồng bộ, xử lý lỗi và đánh đổi. Phân biệt baseline modular monolith, kiến trúc microservices mục tiêu và phiên bản thực tế đã triển khai. Không tự thêm broker, gateway, service, cơ chế saga/outbox hoặc công nghệ chưa có bằng chứng. Nêu lý do giữ Order và Table cùng miền nếu quyết định này vẫn còn hiệu lực.

### 6.5. Giao diện và hiện thực chức năng

Mô tả chức năng phục vụ ai, thao tác chính, phản hồi hệ thống, ràng buộc và kết quả. Chọn ảnh minh chứng có ý nghĩa, không chụp mọi màn hình hoặc kể từng nút. Giải thích xử lý phía backend khi có liên quan đến tính đúng đắn. Không dùng ảnh giao diện làm bằng chứng duy nhất cho tính toàn vẹn dữ liệu hoặc bảo mật.

Ví dụ: “Khi thu ngân xác nhận thanh toán thành công, hệ thống cập nhật trạng thái đơn hàng và kiểm tra các đơn đang hoạt động tại bàn. Bàn chỉ được chuyển về trạng thái trống khi không còn đơn hàng đang hoạt động.” Chỉ dùng như mô tả hiện thực nếu đã xác minh quy tắc này trong phiên bản báo cáo.

## 7. Bảng biểu, hình vẽ, công thức và minh chứng

- Đánh số nhất quán theo chương, ví dụ Bảng 4.1, Hình 4.2 (quy ước đề xuất nếu mẫu trường không quy định khác). Mỗi bảng/hình được nhắc đến trong nội dung, đặt gần đoạn phân tích liên quan.
- Tên ngắn gọn, phản ánh nội dung; đơn vị đặt ở tiêu đề/cột phù hợp; nguồn ghi phía dưới. Theo hướng dẫn TTTN được cung cấp, tên hình cũng đặt phía trên; nếu hướng dẫn ĐAKLTN quy định khác thì ưu tiên hướng dẫn chính thức.
- Hình tự xây dựng ghi nguồn phù hợp, chẳng hạn “Nguồn: Tác giả xây dựng”; hình hoặc số liệu kế thừa ghi nguồn thực tế và trích dẫn. Không gán nguồn tác giả cho tài liệu lấy từ bên ngoài.
- Sơ đồ rõ chữ, nhất quán ký hiệu, không cắt mất nội dung; ảnh chụp loại bỏ token, mật khẩu, dữ liệu cá nhân và thông tin thanh toán nhạy cảm. Giữ ảnh gốc và file draw.io khi có.
- Bảng dài lặp hàng tiêu đề khi sang trang; không chia hàng tùy tiện. Biểu đồ có trục, đơn vị, chú giải khi cần; không dùng thang đo gây hiểu nhầm. Công thức giải thích ký hiệu và đơn vị; cách đánh số theo hướng dẫn ĐAKLTN cần bổ sung.
- Không lặp toàn bộ số liệu trong cả bảng, biểu đồ và văn bản; phần văn bản tập trung nhận xét, so sánh và ý nghĩa.

## 8. Kiểm thử và đánh giá thực nghiệm

Trình bày theo thứ tự: mục tiêu → môi trường và phiên bản → dữ liệu/kịch bản → tiêu chí → kết quả → nhận xét → giới hạn. Với kiểm thử chức năng, nêu điều kiện đầu vào, thao tác, kết quả kỳ vọng, kết quả thực tế và trạng thái đạt/không đạt. Không đánh dấu đạt khi chưa thực hiện.

Với k6, ghi rõ commit, thời điểm, đường truy cập HTTP/HTTPS, VUs, thời lượng, dữ liệu, cấu hình máy, ngưỡng, số request, avg, p95, tỷ lệ lỗi và checks. Phân biệt p95 với thời gian trung bình và cực đại. Không suy ra số đơn từ số request. Khi so sánh trước/sau chuyển đổi, kiểm soát workload, seed, tài nguyên, đường truy cập và vị trí máy phát tải; ghi rõ sai khác còn tồn tại. Không gán số liệu baseline cho phiên bản mới. Không kết luận microservices nhanh hơn nếu chưa có phép so sánh phù hợp.

Phân tích CPU/RAM dựa trên phương pháp đo và phạm vi thử; phân biệt CPU non-idle với thời gian thực thi, RAM sử dụng với MemAvailable. Không kết luận giới hạn tải tối đa chỉ từ một kịch bản. Ghi rõ ảnh hưởng của việc k6 chạy cùng máy nếu có. Các lỗi phát hiện trong thử nghiệm cần nêu hiện tượng, nguyên nhân đã xác minh, tác động, giải pháp và trạng thái xử lý; không che giấu lỗi hoặc biến giả thuyết thành kết luận.

Ví dụ: “Trong phạm vi tải được thử nghiệm, p95 đạt 398,29 ms, thấp hơn ngưỡng 500 ms. Kết quả này cho thấy phiên bản được kiểm thử đáp ứng tiêu chí độ trễ đã đặt ra; chưa đủ cơ sở để xác định giới hạn tải tối đa.” Đây là ví dụ sử dụng số liệu baseline lịch sử, không phải kết quả phiên bản cuối.

## 9. Trích dẫn và tài liệu tham khảo

Hướng dẫn TTTN dẫn chiếu sang hướng dẫn ĐAKLTN nhưng không cung cấp quy tắc chi tiết. Vì vậy chưa chốt IEEE, APA hoặc kiểu đánh số cụ thể. Cần lấy mẫu chính thức của trường trước khi định dạng cuối.

Trong quá trình soạn, ưu tiên tài liệu chính thức của công nghệ, tiêu chuẩn, sách và công trình khoa học phù hợp. Ghi đủ tác giả/tổ chức, tên tài liệu, năm hoặc phiên bản, URL/DOI và ngày truy cập nếu phù hợp. Trích dẫn tại vị trí sử dụng luận điểm, hình, bảng hoặc số liệu bên ngoài; danh mục cuối phải khớp trích dẫn trong bài. Diễn đạt bằng lời của tác giả báo cáo, không sao chép nguyên văn dài; trích nguyên văn cần đánh dấu và ghi nguồn. Không tạo nguồn, DOI, tác giả, năm xuất bản hoặc kết quả nghiên cứu giả. Nếu chưa xác minh, đánh dấu cần bổ sung nguồn thay vì bịa trích dẫn.

## 10. Quy tắc làm việc dành cho AI hỗ trợ viết báo cáo

1. Đọc yêu cầu cụ thể, tài liệu dự án và phần báo cáo liên quan trước khi viết. Khi có file được chỉ định, dựa vào nội dung thực tế của file.
2. Ưu tiên bằng chứng đúng phiên bản: mã nguồn/commit, kết quả kiểm thử, xác nhận mới của sinh viên, báo cáo đã nộp, tài liệu thiết kế lịch sử, sau cùng là đề xuất AI. Quy định trường và GVHD ưu tiên về hình thức/phạm vi được duyệt.
3. Nếu nguồn mâu thuẫn hoặc thiếu thông tin quan trọng, nêu rõ và hỏi hoặc yêu cầu kiểm chứng. Không âm thầm sửa số liệu hay hợp nhất các phiên bản.
4. Khi được yêu cầu viết một mục, cung cấp nội dung có thể đưa trực tiếp vào báo cáo, đúng cấp mục, đúng văn phong. Tách ghi chú biên tập, giả định, nguồn cần kiểm chứng khỏi phần văn bản chính.
5. Khi chỉnh sửa, giữ ý nghĩa, số liệu, thuật ngữ và quyết định đã thống nhất; chỉ thay đổi phạm vi được yêu cầu. Không tự đổi tên đề tài hoặc dàn ý đã duyệt.
6. Không tự thêm chức năng, service, công nghệ, số liệu, kết quả triển khai, tỷ lệ hoàn thành hoặc tuyên bố bảo mật. Phân biệt đã triển khai, đã kiểm chứng, đề xuất và chưa xác minh.
7. Khi có quyết định kỹ thuật mới, đề xuất cập nhật Project Memory.md; không đánh dấu hoàn thành khi mới có phương án. Tài liệu này quy định cách viết, không thay thế tài liệu kiến trúc.
8. Không đưa nội dung trò chuyện, prompt, lời nhận xét của AI hoặc thông tin bí mật vào báo cáo chính thức.

## 11. Checklist trước khi hoàn thiện

- [ ] Đúng tên đề tài, phạm vi, bố cục và mẫu trường/GVHD.
- [ ] Đúng định dạng A4, Times New Roman 13, giãn dòng, lề và số trang theo quy định đã xác nhận.
- [ ] Tiêu đề, mục lục, danh mục hình/bảng và tham chiếu chéo đã cập nhật.
- [ ] Thuật ngữ, tên công nghệ, enum, đơn vị và số liệu thống nhất.
- [ ] Không trùng lặp giữa các chương; không có đoạn lý thuyết thừa hoặc lời văn quảng cáo.
- [ ] Biểu đồ, ERD, API và mô tả nghiệp vụ khớp phiên bản mã nguồn tương ứng.
- [ ] Phân biệt kiến trúc hiện trạng, mục tiêu và kết quả chuyển đổi thực tế.
- [ ] Kết quả kiểm thử có minh chứng, điều kiện đo và giới hạn; không gán kết quả cũ cho bản mới.
- [ ] Hình, bảng, công thức có tên/số/đơn vị/nguồn phù hợp; trích dẫn và danh mục tài liệu tham khảo khớp nhau.
- [ ] Không còn thông tin nhạy cảm, ghi chú nội bộ, placeholder hoặc nhận định chưa kiểm chứng trong bản nộp.

## Phụ lục A. Hướng dẫn hình thức trình bày TTTN do sinh viên cung cấp

Phần này giữ nội dung tham chiếu gốc (chuẩn hóa ký tự mã hóa HTML và định dạng Markdown). Không mặc định giới hạn dung lượng, quy cách đóng bìa hoặc các dẫn chiếu chưa có nội dung chi tiết là quy định chính thức của ĐAKLTN.

**1. Hình thức trình bày báo cáo TTTN**

Báo cáo TTTN được trình bày ngắn gọn, rõ ràng, mạch lạc, sạch sẽ, không được tẩy xoá, có đánh số trang, đánh số bảng biểu, hình vẽ, đồ thị. Báo cáo TTTN đóng bìa mềm, trang bìa và bìa phụ làm theo mẫu.

***1.1. Trình bày trang in***

- Báo cáo TTTN trình bày trên một mặt giấy trắng khổ A4 *(210 x 297 mm),* số lượng từ 30-40 trang, được tính kể từ phần Mở đầu đến hết phần Kết luận, sử dụng chữ *(Times New Roman)* cỡ 13 của hệ soạn thảo Microsoft Word hoặc tương đương; sử dụng bảng mã Unicode; mật độ chữ bình thường, không được nén hoặc kéo dãn khoảng cách giữa các chữ; dãn dòng đặt ở chế độ 1,5 lines; lề trên 2,5 cm; lề dưới 2,5 cm; lề trái 3,5 cm; lề phải 2,5 cm. Nếu có bảng biểu, hình vẽ trình bày theo chiều ngang khổ giấy thì đầu bảng là lề trái của trang;
- Số trang được đánh ở giữa, phía trên đầu mỗi trang giấy, từ phần Mở đầu đến hết phần Kết luận đánh số bằng chữ số Arập, các phần còn lại đánh số bằng chữ số Lamã viết thường.

***1.2. Đánh số mục và tiểu mục***

Các mục của báo cáo TTTN được trình bày và đánh số thành nhóm số, nhiều nhất gồm bốn chữ số với số thứ nhất chỉ số chương, tương tự như hướng dẫn cho ĐAKLTN.

***1.3. Bảng biểu, hình vẽ, công thức***

- Tương tự như hướng dẫn cho ĐAKLTN;
- Bảng biểu, hình, đồ thị .. phải có tên, đơn vị tính, nguồn (tên, đơn vị tính ở phía trên, nguồn ở phía dưới bảng biểu, hình, đồ thị...).

***1.4. Trích dẫn và sắp xếp tài liệu tham khảo***

Tương tự như hướng dẫn cho ĐAKLTN.

## Phụ lục B. Quản lý phiên bản quy chuẩn

Khi có hướng dẫn ĐAKLTN chính thức hoặc góp ý GVHD, cập nhật phiên bản, ngày, nội dung thay đổi và nguồn xác nhận. Các điểm cần xác minh: dung lượng, bìa, kiểu trích dẫn, đánh số công thức, định dạng tiêu đề, quy tắc số trang phần đầu/phụ lục và vị trí tên hình. Không tự động cập nhật tài liệu giữa các cuộc trò chuyện.
