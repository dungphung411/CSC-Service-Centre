# Quyết định kỹ thuật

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
