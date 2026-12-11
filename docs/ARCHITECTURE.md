# Kiến trúc CSC Service Center

## Beta v0.1

| Thành phần | Trách nhiệm ở Beta |
|---|---|
| React, TypeScript và Vite | Hai bố cục portal, định tuyến hash, tra cứu, tương tác với dữ liệu mẫu và kiểm tra readiness qua proxy cùng origin |
| Tailwind và thành phần React dùng chung | Giao diện responsive, theme, mẫu bảng và trạng thái |
| ECharts và React Flow | Biểu đồ xu hướng và sơ đồ hạ tầng mẫu |
| FastAPI | Metadata phiên bản, liveness và readiness. Bắt buộc chạy dưới chế độ development/demo |
| PostgreSQL và Redis | Dịch vụ nền trong mạng nội bộ của Compose. Endpoint readiness kiểm tra kết nối thực tế với cả hai |
| Nginx | Phục vụ frontend đã build và proxy API theo đường dẫn cùng origin |

```mermaid
flowchart TD
  portal["Trình duyệt và portal demo"]
  web["Nginx"]
  api["FastAPI"]
  postgres["PostgreSQL"]
  redis["Redis"]
  portal --> web
  web --> api
  api --> postgres
  api --> redis
```

Trong bản demo, `frontend/src/demo.ts` là nguồn dữ liệu nền. Luồng giao diện dùng ID cố định để nối cảnh báo, incident và ticket. Khởi tạo ticket, đổi trạng thái và thêm ghi chú áp dụng lên dữ liệu cục bộ trong trình duyệt. Theme dùng cùng cơ chế lưu. Trạng thái xác nhận cảnh báo và đọc thông báo chỉ tồn tại trong phiên. Kết quả AI được tạo bằng hàm định sẵn từ snapshot mẫu và ticket thuộc khách hàng đang chọn.

Portal khách hàng giới hạn màn hình mẫu, ticket và ghi chú công khai theo Northstar. Dữ liệu giả lập đầy đủ nằm trong bundle frontend. Kiểm thử UI dành cho hành vi hiển thị demo. Việc xác thực danh tính, phân quyền máy chủ và cách ly dữ liệu thật thuộc Phase 03.

## Các giai đoạn tích hợp

Zabbix phụ trách thu thập và lưu lịch sử giám sát. Zammad phụ trách hội thoại và trạng thái ticket theo cấu hình. CSC quản lý portal, ánh xạ tài nguyên theo khách hàng, incident, SLA, audit và luồng tự động hóa. Gemini sẽ được gọi từ backend theo chính sách đã phê duyệt cho từng khách hàng. Adapter, cơ sở dữ liệu nghiệp vụ, OIDC/RBAC và webhook nằm trong các phase kế tiếp.

## Workspace dev mặc định

Hai màn hình login dùng chung API workspace và PostgreSQL. Backend xác định quyền từ phiên đã lưu. Customer Portal đọc dữ liệu theo tenant gắn với tài khoản. CSC Service có quyền cấu hình Monitoring. Backend kiểm tra URL, host group và token theo cấu hình riêng cho từng tenant, sau đó trả host, metric và dữ liệu lịch sử cho portal.

Build mặc định và Vite dev đều mở workspace xác thực. Bộ 12 màn hình mẫu chạy qua lệnh dev riêng và dùng fixtures. Workspace xác thực chỉ mở các tính năng đã nối backend.
