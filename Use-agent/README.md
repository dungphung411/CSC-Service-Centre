# Hướng dẫn dùng agent cho CSC Service Centre

Mở Codex tại thư mục `D:\Project\CSC-Service-Centre`. Khi muốn sửa một tính năng, gọi tên module theo sidebar và mô tả điều anh muốn thấy hoặc làm được. Có thể gửi ảnh rồi chỉ vị trí cần sửa. Agent sẽ đối chiếu [AGENTS.md](../AGENTS.md) với mã đang có để tìm đúng màn hình và luồng liên quan.

## 1. Viết yêu cầu sao cho agent hiểu đúng

- **Vị trí.** Tên module, màn hình hoặc tab. Nếu hai portal nhìn khác nhau, ghi rõ `CSC Engineer`, `Customer Portal` hoặc cả hai.
- **Mục tiêu.** Mô tả thao tác hoặc vấn đề đang gặp. Với lỗi, ghi các bước để gặp lại và kết quả thực tế. Nếu gửi ảnh, chỉ rõ vị trí trên ảnh.
- **Kết quả mong muốn.** Nói rõ sau khi bấm, lọc, đổi trạng thái hoặc tải lại trang thì người dùng thấy gì. Chi tiết chưa có yêu cầu có thể để agent chọn theo giao diện hiện tại.
- **Phạm vi.** Ghi rõ cần chỉnh UI, làm tương tác trên dữ liệu demo, thêm backend hay tích hợp dịch vụ thật. Với yêu cầu ảnh hưởng nhiều module, ghi thứ tự cần làm.
- **Cách nghiệm thu.** Cho một tình huống có thể thử lại. Với lỗi, có thể dùng chính các bước tái hiện. Nếu có dữ liệu cũ, nói rõ hành vi cần có sau khi cập nhật.

Yêu cầu nhỏ có thể viết gọn như sau:

> **Overview, portal CSC Engineer.** Ở biểu đồ Health trend, làm cho chú giải dễ đọc hơn trên màn hình nhỏ. Dùng màu trạng thái hiện có. Kiểm tra bản sáng và tối, rồi gửi đường dẫn để tôi xem local.

Với yêu cầu dài, có thể sao chép mẫu này và điền các dòng phù hợp:

```text
Module / màn hình / portal:
Hiện tại hoặc các bước gặp lỗi:
Tôi muốn người dùng làm được:
Phạm vi lần này: UI / dữ liệu demo / backend / tích hợp
Khi nào tôi coi là đạt:
Ảnh hoặc log đã ẩn thông tin nhạy cảm, nếu có:
Thực hiện trực tiếp trong dự án và báo cách để tôi kiểm tra local.
```

## 2. Tên module trong Beta

| Nhóm sidebar | Gọi module | Đường dẫn local | Dùng khi yêu cầu về |
|---|---|---|---|
| Workspace | **Overview** | `#/overview` | KPI, sức khỏe hệ thống, biểu đồ xu hướng, lọc theo khách hàng |
| Workspace | **Customers** | `#/customers` | Danh sách khách hàng, Customer Detail, site và các tab chi tiết |
| Operations | **Monitoring** | `#/monitoring` | Trạng thái tài nguyên, cảnh báo, mức độ nghiêm trọng, thời điểm lấy mẫu |
| Operations | **Support** | `#/support` | Hàng đợi ticket, chi tiết ticket, phản hồi, ghi chú nội bộ |
| Operations | **Incidents** | `#/incidents` | Danh sách sự cố, timeline, cảnh báo nguồn và ticket liên quan |
| Infrastructure | **Assets** | `#/assets` | Danh mục tài sản, host, trạng thái và vị trí |
| Infrastructure | **Topology** | `#/topology` | Sơ đồ site, cụm, node và storage |
| Intelligence | **AI Assistant** | `#/ai` | Trang trợ lý, nút trợ lý nổi, hội thoại và nguồn tham chiếu |
| Intelligence | **Knowledge** | `#/knowledge` | Tìm kiếm SOP, FAQ và bài hướng dẫn |
| Business | **Contract & SLA** | `#/contracts` | Gói dịch vụ, giờ hỗ trợ và mục tiêu SLA |
| Business | **Reports** | `#/reports` | Báo cáo sức khỏe, ticket, kỳ báo cáo và bộ lọc |
| Administration | **Settings** | `#/settings` | Tuỳ chọn giao diện, trạng thái tích hợp và kiểm tra API |

Dùng các tên **Sidebar**, **Top bar**, **Global Search**, **Notifications** hoặc **Theme** cho yêu cầu thuộc phần dùng chung. Mở route bằng cách nối vào URL frontend local đang chạy, ví dụ `http://localhost:5173/#/support`. Customer Portal ở Beta hiện mở **Overview, Monitoring, Support, Assets, AI Assistant, Knowledge và Reports**.

## 3. Ví dụ có thể dùng ngay

### Sửa màn hình và tương tác demo

> **Support → Ticket queue, cả hai portal.** Thêm bộ lọc Priority cạnh Status. Khi chọn P1 rồi đổi Status, danh sách phải áp dụng đồng thời hai bộ lọc. Có trạng thái rỗng khi không có kết quả và nút xoá bộ lọc. Kiểm tra Customer Portal chỉ lọc trên ticket của khách hàng đó.

### Báo lỗi có cách kiểm tra lại

> **Support → Ticket detail, portal CSC Engineer.** Tôi mở một ticket, chọn Pending rồi tải lại trang. Nếu trạng thái quay về Open thì hãy tái hiện và sửa. Sau khi sửa, Pending phải được giữ qua reload với cả ticket mẫu và ticket mới tạo.

### Yêu cầu đi qua nhiều module

> **Monitoring → Incidents → Support.** Làm rõ liên kết trong luồng demo Apex Manufacturing. Từ cảnh báo node Proxmox, tôi cần mở đúng incident, rồi từ incident mở đúng ticket hiện có. Làm lần lượt theo ba màn hình. Cho tôi các bước bấm để kiểm tra và thử cả trường hợp incident chưa có ticket.

### Lên thiết kế trước khi làm tích hợp

> **Monitoring, tích hợp Zabbix.** Lên phương án trước, chưa sửa mã. Đề xuất một bước thử nghiệm với Zabbix test được phép sử dụng, một site Proxmox, quyền chỉ đọc và cách ánh xạ host theo khách hàng. Nêu cách kiểm tra khi mất kết nối hoặc dữ liệu cũ, cùng điều kiện để chuyển từ demo sang dữ liệu thật.

Khi đã chốt phương án, có thể giao tiếp thẳng vào bước cần làm, chẳng hạn **“Triển khai bước đọc dữ liệu từ Zabbix test theo phương án đã chốt. Kiểm tra kết nối, ánh xạ và trạng thái dữ liệu cũ.”** Cấu hình endpoint và thông tin xác thực ở môi trường local được phép sử dụng. Gửi log đã che token, mật khẩu và thông tin khách hàng nếu cần phân tích trong chat.

## 4. Góp ý sau khi xem local

1. Mở route hoặc làm theo các bước agent đã trả. So kết quả với hành vi anh yêu cầu, nhất là các thao tác lưu dữ liệu và các màn hình dùng chung giữa hai portal.
2. Gửi góp ý bám theo màn hình đã xem. Ví dụ **“Support → Ticket queue. Bộ lọc dùng đúng rồi. Trên màn hình 390 px, chuyển Priority xuống hàng dưới và giữ nút Clear filters cạnh ô Search.”**
3. Với mỗi phần đã sửa, dùng kết quả bàn giao để biết thay đổi nằm ở đâu, kiểm tra local thế nào, test nào đã chạy và còn gì chưa xác nhận. Nếu anh đã tự build hoặc test, ghi rõ lệnh và kết quả để agent tiếp tục từ đó.

Khi xây tính năng mới, ưu tiên một luồng có thể bấm thử từ đầu đến cuối. Với tính năng dùng dữ liệu thật, yêu cầu agent xác định nguồn dữ liệu, quyền truy cập theo khách hàng và hành vi khi dịch vụ lỗi trước khi nối vào luồng. Xem [roadmap](../docs/ROADMAP.md) để đặt việc vào đúng phase và [README dự án](../README.md) để chạy local.

Khi giao việc cho Monitoring, Support, Login, Customers hoặc Topology, dùng [luồng sản phẩm và tiêu chí pilot](../docs/PRODUCT_FLOWS.md) làm chuẩn.
