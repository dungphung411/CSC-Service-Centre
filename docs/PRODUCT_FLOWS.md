# Luồng phát triển CSC Service Centre sau Beta

Giữ 12 module hiện có. Ưu tiên đưa **Monitoring** và **Support** từ demo sang dùng được với một khách hàng thử nghiệm. **Login** và **Customers** cung cấp danh tính, phạm vi truy cập và thông tin kết nối cho hai luồng này. **Topology** dùng dữ liệu đã nhập và cho phép bổ sung sơ đồ khi nguồn giám sát thiếu thông tin kết nối.

<a id="du-lieu-pilot"></a>

## Dữ liệu cần cho pilot

| Phạm vi | Thông tin cần cung cấp | Nơi cấu hình hoặc nguồn |
|---|---|---|
| Môi trường CSC | URL frontend dev, một tài khoản CSC và một tài khoản Customer, tên khách hàng và mã tenant. Muốn kiểm tra cách ly cần thêm một tenant thử nghiệm. | Origin và DB trong `.env`; tạo tài khoản CSC đầu tiên bằng CLI và thêm khách hàng qua Add Customer. |
| Customers | Tên hiển thị hoặc bí danh, site, tên cụm, nền tảng và gói dịch vụ nếu có. | PostgreSQL hiện có tenant; thông tin site, cụm và gói dịch vụ cần cho bước mở rộng hồ sơ thật. |
| Monitoring | URL và phiên bản Zabbix thử nghiệm, ID host group, host mẫu, item key hoặc ID cho CPU, RAM, storage và network. Thêm item quorum/Ceph nếu đã thu thập. | API container cần đi tới endpoint. Cấu hình token chỉ đọc theo tenant trong môi trường backend. |
| Support | URL và phiên bản Zammad thử nghiệm, organization/group ứng với tenant, trạng thái tính là ticket mở, một ticket mẫu và quyền đọc/tạo/phản hồi cần thiết. | Tích hợp Zammad là bước tiếp theo. Khi tích hợp, lưu token ở backend. |
| Overview | Khoảng xem ưu tiên, múi giờ, ngưỡng dữ liệu cũ, phạm vi đếm tài sản và quy tắc mức cảnh báo. Nếu chưa mở kết nối, dùng export Zabbix/Zammad đã ẩn dữ liệu nhạy cảm để đối chiếu. | PostgreSQL cho số khách hàng, Zabbix cho inventory/telemetry/cảnh báo, Zammad cho số ticket và trạng thái. |

Dashboard pilot hiển thị thời điểm lấy dữ liệu và phạm vi đếm. Tách số host giám sát khỏi tổng inventory nếu hai tập khác nhau. Thiếu nguồn hoặc mất kết nối hiển thị trạng thái tương ứng. Với biểu đồ lịch sử, dùng các điểm có timestamp và đơn vị từ nguồn. Ảnh banner hiện là minh họa. Có thể cung cấp logo CSC hoặc ảnh hạ tầng đã duyệt nếu cần nhận diện thương hiệu.

## 1. Đăng nhập vào hai portal

- **CSC Service Login** đưa nhân sự CSC vào portal vận hành. Nhân sự được xem và xử lý các khách hàng thuộc phạm vi được giao.
- **Customer Login** đưa khách hàng vào portal riêng để xem tài nguyên, tình trạng dịch vụ và ticket thuộc phạm vi của họ.
- Dùng hai màn hình hoặc đường dẫn đăng nhập và chung nền tảng danh tính OIDC theo kiến trúc hiện tại. Backend kiểm tra vai trò và membership khi truy cập API. Kiểm thử cả truy cập trực tiếp bằng URL hoặc ID của khách hàng khác.

## 2. Tạo khách hàng và nhập thông tin cụm

Trong module **Customers**, người dùng CSC có quyền thực hiện:

1. **Create Customer** để tạo hồ sơ khách hàng và khai báo site. Có thể lưu hồ sơ trước khi thiết lập giám sát.
2. **Import** để chọn hồ sơ khách hàng, site và nguồn giám sát. Ưu tiên Zabbix. Cho phép thêm adapter nguồn API khác khi có yêu cầu và đã xác minh dữ liệu nguồn.
3. Kiểm tra kết nối. Đọc danh sách cụm và tài nguyên nguồn cho phép, hiển thị bản xem trước để người dùng xác nhận ánh xạ trước khi nhập.
4. Nhập asset, liên kết cụm/site và nhận snapshot trạng thái ban đầu nếu nguồn cung cấp. Khi nhập lại, cập nhật bản ghi theo định danh nguồn đã ánh xạ để tránh trùng. Hiển thị kết quả, mục lỗi hoặc mục thiếu ánh xạ và thời điểm đồng bộ gần nhất.

Kết nối chạy ở backend CSC, dùng quyền đọc phù hợp. Luồng ưu tiên là **cụm khách hàng → kênh giám sát được phép → Zabbix → backend CSC → portal**. Có thể dùng Zabbix Proxy hoặc đường kết nối riêng đã được phê duyệt theo mô hình từng site. Phạm vi nguồn, tài nguyên và khoá ánh xạ phải gắn với đúng khách hàng.

## 3. Monitoring có biểu đồ sức khỏe cụm

CSC Service chọn **Customers → Customer Detail → Monitoring** hoặc đi từ module **Monitoring**, rồi chọn site/cụm. Customer Portal hiển thị dữ liệu theo quyền của khách hàng đăng nhập.

- Hiển thị trạng thái cụm/node và biểu đồ lịch sử có khoảng thời gian, đơn vị và thời điểm mẫu cuối. Pilot ưu tiên Proxmox VE, với CPU, RAM, dung lượng và các chỉ số quorum hoặc Ceph khi nguồn cung cấp.
- Phân biệt trạng thái thiết bị với tình trạng nguồn dữ liệu. Khi dữ liệu cũ, thiếu hoặc kết nối bị lỗi, ghi rõ trạng thái và thời điểm mẫu cuối.
- Tiêu chí kiểm tra pilot là chọn đúng cụm, xem trạng thái và đồ thị từ nguồn thật đã được phép, rồi xác nhận cách giao diện hiển thị khi có khoảng trống dữ liệu hoặc nguồn tạm mất kết nối.

## 4. Support cho khách gửi và theo dõi ticket

1. Khách đăng nhập **Customer Portal → Support**, tạo ticket, xem trạng thái và gửi phản hồi công khai.
2. Nhân sự CSC vào **CSC Service Portal → Support**, tiếp nhận và xử lý ticket trong phạm vi được giao. Phản hồi công khai xuất hiện ở portal khách hàng. Ghi chú nội bộ chỉ hiển thị cho nhân sự CSC có quyền.
3. Backend CSC tích hợp Zammad. Lưu ánh xạ tenant và ID ticket nguồn, đồng bộ hội thoại và trạng thái theo chính sách đã cấu hình. Kiểm tra lại trước khi gửi lại yêu cầu tạo ticket nếu lần trước chưa rõ kết quả.

Tiêu chí pilot là gửi và cập nhật một ticket qua hai portal với Zammad thử nghiệm được phép, kiểm tra phản hồi công khai và xác nhận cách ly ticket, ghi chú giữa các khách hàng.

## 5. Topology từ dữ liệu nguồn hoặc import

- **Tự dựng.** Tạo sơ đồ khách hàng/site/cụm và các node, storage, thiết bị mạng từ mô hình tài nguyên đã nhập. Chỉ tự vẽ liên kết mạng khi nguồn có dữ liệu quan hệ phù hợp. Các node hoặc link có trạng thái thì hiển thị kèm nguồn và độ mới của dữ liệu.
- **Import sơ đồ.** Khi nguồn thiếu quan hệ mạng, cho phép nhập sơ đồ theo mẫu sẽ được chốt khi triển khai. Xem trước các node/link và ghép với asset đã có trước khi lưu. Hiển thị riêng nguồn quan hệ do người dùng nhập và trạng thái theo dữ liệu giám sát nếu đã ánh xạ.
- **Tiêu chí pilot.** Sơ đồ tự dựng hiển thị quan hệ có bằng chứng. Một sơ đồ nhập tay có thể bổ sung link còn thiếu và mở đúng asset khi link đã ánh xạ.

## 6. Thứ tự đề xuất cho pilot

| Mốc | Đầu ra cần review |
|---|---|
| Nền tảng portal và khách hàng | Hai màn hình login, phân quyền backend và **Create Customer**. |
| Pilot Monitoring và Support | **Import** từ Zabbix cho một site/cụm, trang sức khỏe có đồ thị, và ticket hai chiều qua Zammad. Cả hai luồng dùng chung customer/site scope. |
| Topology trên dữ liệu pilot | Vẽ các quan hệ nguồn cung cấp và bổ sung luồng import cho phần mạng còn thiếu. |

Đây là tiêu chí phát triển và nghiệm thu cho các mốc kế tiếp. Tiến độ thực tế được theo dõi trong [ROADMAP.md](ROADMAP.md) và [BUILD_LOG.md](BUILD_LOG.md).
