# Roadmap CSC Service Center

Beta ưu tiên Overview, Customers, Monitoring và Support. Bản build mặc định của portal CSC Service hiển thị cả 12 module. Các module chờ tích hợp hiển thị Maintenance. Bản demo giữ các màn hình Beta hiện có để review. Ưu tiên xác minh Zabbix thật cho một cụm Proxmox và kiểm tra phạm vi truy cập của hai portal, sau đó tích hợp luồng ticket hai chiều qua Zammad.

Sau Beta, ưu tiên **Monitoring với Zabbix** và **Support với Zammad**. Nền tảng chung gồm hai luồng đăng nhập, phân quyền backend và tạo hồ sơ khách hàng. Sau đó dùng dữ liệu cụm đã nhập cho đồ thị và topology. Xem [luồng và tiêu chí pilot](PRODUCT_FLOWS.md).

| Phase | Hạng mục | Trạng thái và tiêu chí |
|---|---|---|
| 01 · Foundation | React, FastAPI, Compose, PostgreSQL, Redis, env và tài liệu local | Đã có mã và cấu hình. Còn kiểm tra khởi tạo Git, cài phụ thuộc, build Compose và smoke test API. |
| 02 · Beta UI | 12 phân hệ, hai portal, dữ liệu mẫu, ticket, xu hướng, topology và AI mô phỏng | Đã có mã và bộ kiểm thử. Còn xác nhận build đầy đủ, Playwright, browser console và layout trên trình duyệt. |
| 03 · Core backend | Hai màn hình login CSC Service/Customer, OIDC/RBAC, migrations và Create Customer | Kế hoạch. Kiểm thử truy cập chéo và xác thực trước tích hợp ngoài. |
| 04 · Monitoring | Import tài nguyên theo khách hàng/site từ Zabbix, đồ thị sức khỏe cụm, freshness và reconciliation. Topology tự dựng hoặc import theo dữ liệu nguồn | Đã có bộ chọn nguồn và nhập inventory Zabbix từ demo hoặc JSON trong Beta. Kết nối API trực tiếp, đồng bộ, topology và đồ thị thật vẫn thuộc pilot, cần xác minh với Zabbix test được phép sử dụng. |
| 05 · Ticket | Zammad, khách tạo và theo dõi ticket, CSC xử lý và đồng bộ phản hồi công khai hoặc ghi chú nội bộ, tệp đính kèm | Kế hoạch. Xác minh với Zammad test và kiểm tra chống tạo trùng. |
| 06 · Automation | Alert → incident → ticket, SLA, recovery và thông báo | Kế hoạch. Kiểm tra lặp, timeout và thứ tự sự kiện. |
| 07 · AI & KB | Gemini, RAG, công cụ theo scope, trích nguồn và phê duyệt | Kế hoạch. Kiểm tra cách ly dữ liệu, lỗi provider và ngân sách. |
| 08 · Enterprise | SLA đầy đủ, báo cáo, bảo mật, sao lưu, phục hồi và runbook | Kế hoạch. Kiểm thử vận hành và nghiệm thu trước triển khai thật. |

### Tiến độ đăng nhập và Monitoring

Dev mở hai màn hình login, dùng tài khoản và phiên trong PostgreSQL, cấu hình kết nối Zabbix theo tenant và đọc host, metric, lịch sử. Giao diện và điều hướng đã được xác minh với API mô phỏng. Còn kiểm thử PostgreSQL và Zabbix qua mạng thật, rồi hoàn thiện OIDC, phân quyền CSC theo phạm vi tenant và các nguồn giám sát khác.

Customers · 14/12/2026. CSC Service có thể tạo hồ sơ và tùy chọn cấp tài khoản Customer Portal từ giao diện. Cần xác minh giao dịch trên PostgreSQL thật.

14/12/2026 · Monitoring hỗ trợ nhập token theo khách hàng từ GUI, tải hostgroup.get và lưu token mã hóa trong PostgreSQL. Khóa riêng nằm trên máy backend. Cấu hình môi trường cũ vẫn dùng được. Cần xác minh trên Zabbix thật.

14/12/2026 · Monitoring → Hosts → chọn host để xem CPU, RAM, dung lượng, VM, LXC, quorum, IP node và lưu lượng theo interface. Bấm số liệu để xem lịch sử. Dữ liệu phụ thuộc template Zabbix Proxmox VE by HTTP và các item net.if.in/out. Dấu gạch ngang thể hiện thiếu mẫu hoặc item không được hỗ trợ.


## 2026-12-16 · Zammad manual mapping

Phase 05 in progress. Organization-first manual mapping, audit, customer integration status and authorized downloads implemented locally. Pending real API and PostgreSQL restart checks, Compose rebuild, light/dark responsive checks, full queue statistics and filters, upload and email automation verification.

## 2026-12-16 · Zammad access

Settings → User manages Zammad administration for existing Service accounts. Verify initial selection and revocation against isolated PostgreSQL. Broader role management remains pending.

## Kiểm chứng trước phát hành sau đợt rà soát 2026-12-17

- Chạy Compose trên staging cô lập, đo image, thời gian khởi động, log rotation và shutdown trong lúc worker bận.
- Thử hai worker, mất kết nối sau POST, quyền đổi giữa phiên, webhook trùng và recovery khi flapping. Kiểm tra rule Zammad với hộp thư thử.
- Thu số liệu p95 và kế hoạch truy vấn có tải trước quyết định về Redis, pool, index và tách worker. Xem [quyết định kỹ thuật](DECISIONS.md).

### Phase 05 · Reply attachments

Đã kiểm thử với mock cho Public Reply, Internal Note, CC, giới hạn file, tải theo quyền và timeout. Còn kiểm tra staging với Nginx, Zammad Storage và SMTP thử nghiệm.


## 2026-12-17 | Internal beta containers

Internal beta external storage configuration implemented. Pending Docker build, readiness on provisioned services, HTTPS login checks for both portals and recovery rehearsal before rollout.

## 2026-12-17 | Default beta deployment

Default beta and separate dev Compose configured. Verify external readiness and Settings > Zabbix before cutover. Re-enter legacy tokens and confirm tenant host groups.
