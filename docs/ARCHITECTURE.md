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

Build mặc định và Vite dev đều mở workspace xác thực. Bộ 12 màn hình mẫu chạy qua lệnh dev riêng và dùng fixtures.

## Workspace điều hướng Beta

Portal CSC Service dùng cấu hình sidebar chung với demo. Workspace đã xác thực hiển thị Overview và Customers từ danh sách tenant của backend, cùng Monitoring từ nguồn Zabbix tương ứng. Đường dẫn Customers → Monitoring chọn tenant theo danh sách được API trả về. Customer Portal giữ phạm vi tenant do phiên xác thực cấp. Các route chờ tích hợp hiển thị Maintenance.

Customers · 14/12/2026. POST /api/v1/workspace/tenants yêu cầu phiên service và kiểm tra origin. Hồ sơ và tài khoản khách tùy chọn dùng chung giao dịch PostgreSQL.

14/12/2026 · Monitoring hỗ trợ nhập token theo khách hàng từ GUI, tải hostgroup.get và lưu token mã hóa trong PostgreSQL. Khóa riêng nằm trên máy backend. Cấu hình môi trường cũ vẫn dùng được. Cần xác minh trên Zabbix thật.

14/12/2026 · Monitoring → Hosts → chọn host để xem CPU, RAM, dung lượng, VM, LXC, quorum, IP node và lưu lượng theo interface. Bấm số liệu để xem lịch sử. Dữ liệu phụ thuộc template Zabbix Proxmox VE by HTTP và các item net.if.in/out. Dấu gạch ngang thể hiện thiếu mẫu hoặc item không được hỗ trợ.


## 2026-12-16 · Zammad manual mapping

The single CSC support_configuration row retains encrypted credentials and the tenant-slug to Zammad organization ID map. Startup adds name, enabled and support_mapping_audit without resetting records. Under /api/v1/workspace/support, PUT /settings/mappings accepts revision and mappings. Additions validate against active organizations. Revocations work offline. GET /customers/{tenant}/integration reads link health. GET /tickets/{ticket_id}/articles/{article_id}/attachments/{file_id} verifies organization, article visibility and attachment membership before returning a bounded binary download.

## 2026-12-16 · Zammad access

GET and PUT /api/v1/workspace/support/access use CSC sessions, with origin checks on writes. pilot_users.support_admin controls settings and mapping. support_admin_votes handles initial selection. support_access_audit records changes. Zammad tokens remain independent.

## 2026-12-16 · Customers and Support

Customer inventory counts Zabbix host IDs with Proxmox cluster items, unique node keys per source and hosts with agent interfaces. Missing node coverage yields unknown. Customer login replacement is transactional. Legacy duplicates remain until explicit consolidation, with the partial unique index installed on startup once all duplicates are resolved.

## Ticket synchronization

Zammad remains authoritative. Signed webhook deliveries invalidate service queues via a cursor checked every five seconds while active. Customers use scoped REST polling only. The receiver stores delivery metadata and digests, excluding article bodies. Group routing and acknowledgment stay in Zammad. Customer submissions use web articles.
