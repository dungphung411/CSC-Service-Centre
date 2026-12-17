# Quyết định kỹ thuật

## 14/12/2026 — Điều hướng Beta sau đăng nhập

Sidebar CSC Service dùng chung danh mục 12 module với demo. Các route đã nối backend mở màn hình workspace, còn các route chờ tích hợp mở trang Maintenance. Trong Overview thật, số khách hàng và số kết nối Zabbix đã lưu đến từ PostgreSQL. Chỉ số ticket chờ dữ liệu Zammad. Ảnh banner là hình minh họa được dùng cho cả workspace và demo.

## 11/12/2026 · Beta v0.1

| Quyết định | Lý do và tác động |
|---|---|
| Giữ frontend và FastAPI trong thư mục dự án đã chọn | Hỗ trợ chạy riêng giao diện hoặc chạy đủ dịch vụ trên Compose. |
| Dùng Tailwind và các thành phần tự xây dùng chung | Giữ thiết kế CSC và giảm số thư viện giao diện trong bản đầu. Chuyển động dùng CSS, có hỗ trợ reduced motion. |
| Dùng định tuyến hash | Các liên kết demo hoạt động khi triển khai tĩnh và hỗ trợ mở thẳng ticket, cảnh báo hoặc incident. |
| Lưu thao tác ticket trong localStorage và tách AI theo portal trong phiên | Tiện thử lại sau reload mà không cần thiết lập cơ sở dữ liệu nghiệp vụ. Mô hình mẫu dành cho một người thao tác, với luồng đồng bộ nhiều người được triển khai ở backend. |
| Tách backend readiness khỏi dữ liệu mẫu UI | Frontend có thể chạy riêng. Khi chạy đủ Compose, readiness dựa trên kiểm tra PostgreSQL và Redis thực tế. |
| Chọn Redis nhánh 7.2 cho môi trường nền Beta | Nhánh 7.2 dùng BSD 3-Clause theo công bố của Redis. Việc lựa chọn phiên bản, giấy phép và chính sách đóng gói production cần được rà soát lại trước phát hành thương mại. |

Tài liệu upstream đã đối chiếu cho lựa chọn nền tảng và phiên bản gồm [React releases](https://react.dev/versions), [Vite](https://vite.dev/guide/), [FastAPI](https://fastapi.tiangolo.com/deployment/docker/), [Docker Official Images](https://github.com/docker-library/official-images), [ECharts](https://github.com/apache/echarts), [React Flow](https://github.com/xyflow/xyflow) và [Redis licenses](https://redis.io/legal/licenses/). Kết quả giải phụ thuộc, tạo lockfile và build container sẽ được xác nhận trên môi trường kết nối registry.

## Đăng nhập và kết nối Zabbix trong dev

Đăng nhập PostgreSQL và Monitoring Zabbix là luồng dev mặc định. Môi trường thử nghiệm dùng cùng bản code và thiết lập `.env` theo môi trường. Tài khoản được cấp qua CLI, mật khẩu scrypt và phiên HttpOnly. Customer Portal chỉ đọc tenant của tài khoản, còn CSC Service quản lý kết nối. OIDC và phạm vi tenant chi tiết cho nhân sự CSC nằm trong kiến trúc dài hạn.

Có thể cấu hình nhiều tenant trong `CSC_ZABBIX_TARGETS`. Mỗi tenant được duyệt một URL, một host group và một tham chiếu token. Token nằm trong môi trường backend, còn PostgreSQL lưu ánh xạ sau khi kiểm tra Zabbix. Giữ nguyên bảng PostgreSQL của phiên bản trước để bảo toàn tài khoản và cấu hình.

Customers · 14/12/2026. Tạo tài khoản CSC Service đầu tiên qua CLI. Nhân viên dùng Add Customer để cấp mã khách hàng và có thể tạo tài khoản customer cùng lúc, trước khi cấu hình Zabbix.

14/12/2026 · Monitoring hỗ trợ nhập token theo khách hàng từ GUI, tải hostgroup.get và lưu token mã hóa trong PostgreSQL. Khóa riêng nằm trên máy backend. Cấu hình môi trường cũ vẫn dùng được. Cần xác minh trên Zabbix thật.

14/12/2026 · Monitoring → Hosts → chọn host để xem CPU, RAM, dung lượng, VM, LXC, quorum, IP node và lưu lượng theo interface. Bấm số liệu để xem lịch sử. Dữ liệu phụ thuộc template Zabbix Proxmox VE by HTTP và các item net.if.in/out. Dấu gạch ngang thể hiện thiếu mẫu hoặc item không được hỗ trợ.


## 2026-12-16 · Zammad manual mapping

Keep one active endpoint and the existing JSONB map. The API checks unique organization values, tenant keys, revision and endpoint under a transaction lock. Database uniqueness constraints per connection remain deferred. Endpoint replacement clears old grants on confirmed save and retains audit history. PostgreSQL stores Zammad administration rights. A sole Service account is granted initial access. Multiple existing Service accounts must agree on the first administrator in Settings → User. Subsequent grants and revocations require an administrator. Catalog reads stop at an empty page or report an error after 100 nonempty pages. No synchronization with Zammad customer records.
