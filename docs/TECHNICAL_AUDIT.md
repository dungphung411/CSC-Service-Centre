# Kiểm toán Beta · 17/12/2026

Baseline main 0761ca5, git status sạch. Đếm dòng vật lý của .ts, .tsx, .css trong frontend/src và .py trong backend/app. Không tính tests, cấu hình, file sinh tự động, tài nguyên, môi trường Python hoặc thư viện. Tổng 39 file, frontend 4.715 dòng và backend 2.654 dòng.

| Top 20 trước sửa | Dòng |
|---|---:|
| frontend/src/workspace-support.tsx | 980 |
| backend/app/support.py | 831 |
| frontend/src/styles.css | 641 |
| backend/app/workspace_api.py | 542 |
| frontend/src/workspace-monitoring.tsx | 378 |
| backend/app/zabbix.py | 261 |
| frontend/src/workspace-operations.tsx | 244 |
| frontend/src/workspace-customers.tsx | 242 |
| backend/app/automation.py | 232 |
| frontend/src/demo.ts | 213 |
| frontend/src/app.tsx | 181 |
| frontend/src/workspace.tsx | 180 |
| backend/app/workspace_db.py | 167 |
| frontend/src/operations.tsx | 155 |
| frontend/src/workspace-layout.css | 155 |
| backend/app/operations.py | 149 |
| frontend/src/modules.tsx | 144 |
| frontend/src/workspace-overview.tsx | 138 |
| backend/app/main.py | 138 |
| frontend/src/support-sync.tsx | 130 |

## Kết quả rà soát

- TicketCenter vừa điều phối query, bộ lọc, bản nháp vừa render. Cùng file có cấu hình Zammad, cấp quyền, dashboard, email, file đính kèm. Các module import ngược workspace.tsx để gọi API, gây vòng phụ thuộc.
- support.py chứa schema, bộ lọc, phân quyền, xử lý HTML và tệp cùng HTTP routes. workspace_api.py chứa xử lý logo nhị phân, login, tenant và Zabbix. Ưu tiên tách phần thuần trước, giữ dependency FastAPI và đường dẫn.
- LiveInventory và Trend tải cùng history khi metric được chọn nằm trong bốn ô đầu. Monitoring nhập charts.tsx của demo. Customer directory đã giới hạn ba worker, tránh thêm polling theo thẻ.
- Ticket overview 4 dòng sản phẩm gọi 5 lượt catalog và 16 lượt đếm với fixture đủ trạng thái. New, Open và Processing có ngữ nghĩa khác nhau. Không cộng các dòng thay cho tổng toàn cục.
- Automation dùng khóa advisory theo phiên, unique tenant/event và claim trước POST. Cần kiểm tra phản hồi tạo sai mã sự cố, lỗi ở một incident, trang sự kiện lặp và quy tắc thay đổi trong lúc chờ.
- Đã có một luồng cursor webhook kèm timer dự phòng. Chuông và danh sách có mục đích khác nhau. Không gộp thông báo với dữ liệu queue đã lọc.
- CSS workspace-layout ghi đè styles.css để giữ demo độc lập. Kiểm tra khối trùng trong PERFORMANCE.md. Lint và Ruff sạch. Không xác định được dependency có thể gỡ an toàn bằng kiểm tra tĩnh. Giữ React Flow dùng cho demo. Giữ API tương thích và bảng cũ nếu chưa có bằng chứng không dùng.
- Docker CLI không có trong môi trường. Baseline build, test và giới hạn đo trong PERFORMANCE.md.

## Rủi ro còn lại và cách xác minh

- PostgreSQL có khóa chính cho slug, email, digest phiên, tenant cấu hình và khóa singleton. Unique tenant/event và generation/fingerprint xử lý trùng lặp. Index generation/id DESC khớp truy vấn cursor. Tra ticket nội bộ dùng ANY theo lô. Chưa thấy căn cứ thêm index trùng. Đo EXPLAIN (ANALYZE, BUFFERS) cho SELECT trên bản sao trước khi thay đổi. Kiểm tra thêm truy vấn theo tenant/status, kích thước JSONB history, audit, phiên hết hạn và chi phí xóa webhook quá 7 ngày mỗi lần nhận. Chưa đo số kết nối đồng thời hoặc chi phí DDL lúc startup.
- Worker bỏ qua problem suppressed, cần kiểm tra riêng maintenance không bật suppression. Khi có trigger đang hoạt động, chưa xác nhận recovery. Yêu cầu event có r_eventid và đủ thời gian chờ. Kiểm thử thật với hai worker, ngắt DB ngay sau POST, flapping và khởi động lại còn thiếu. Nếu trạng thái Check recovery note, đối chiếu ticket nội bộ trước khi ghi thủ công. Quy tắc email phía Zammad cần kiểm tra độc lập trên staging.
- Service xem nhiều tổ chức. Customer không được nhận cursor toàn cục, chọn organization tùy ý hoặc xem ticket nội bộ. Kiểm thử lại đổi mapping khi đang mở tab, thu hồi quyền và tải file chéo tenant trên staging. Chưa có kết quả xác nhận trực tiếp từ server khách hàng.
- Docker dùng npm ci, build nhiều giai đoạn, nginx phục vụ dist và backend cài requirements trước COPY app. Compose chờ healthcheck, giữ volume và cấu hình riêng. Chỉ thu hẹp build context. Chưa xác minh cache header, giới hạn log, thời gian dừng worker hay image runtime. Cần thử graceful shutdown và chính sách xoay log trên máy có Docker trước phát hành.
