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

## Đăng nhập và kết nối Zabbix trong pilot

Pilot dùng tài khoản PostgreSQL do CSC cấp qua CLI, mật khẩu scrypt và phiên HttpOnly. Tài khoản khách thuộc một tenant, có quyền đọc Monitoring của tenant đó. Tài khoản service được cấu hình kết nối. OIDC và phân quyền nhân sự theo phạm vi khách hàng vẫn theo kiến trúc dài hạn. API pilot chỉ bật ở chế độ development/pilot.

Pilot cho phép một tenant, một endpoint và một host group do người vận hành duyệt qua biến môi trường. Token đặt ở backend. CSC lưu ánh xạ kết nối trong PostgreSQL sau khi test được API và host group. API đọc lịch sử Zabbix theo host/item đã kiểm tra phạm vi. Frontend lấy lại thông tin mỗi 60 giây khi tab mở.
