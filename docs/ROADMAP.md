# Roadmap CSC Service Center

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

### Tiến độ pilot đăng nhập và Monitoring

Đã triển khai mã cho hai màn hình login, lưu tài khoản và phiên trong PostgreSQL, Test/Save Connection, đọc host và đồ thị numeric item từ API Zabbix. Kiểm tra giao diện với API mô phỏng đã đạt. Còn xác minh chạy PostgreSQL và API thật với phiên bản Zabbix, mạng và token của môi trường pilot. OIDC, mô hình nhiều kết nối và phân quyền CSC theo từng khách hàng là bước tiếp theo.
