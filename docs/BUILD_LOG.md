# Build log

## 11/12/2026 · Phase 01 và Phase 02 · Beta v0.1

### Phạm vi đã triển khai

- `frontend/`: portal kỹ sư và khách hàng, 12 phân hệ, dashboard, dữ liệu mẫu, lọc, topology, liên kết cảnh báo/incident/ticket, quản lý hội thoại demo, trợ lý mô phỏng có nguồn và theme. Có unit test cho dữ liệu/ticket/AI và kịch bản Playwright cho luồng chính.
- `backend/`: FastAPI, version info, liveness, readiness PostgreSQL/Redis, kiểm tra cấu hình demo khi khởi động và test HTTP.
- `docker-compose.yml`, hai Dockerfile, Nginx, `.env.example` và `.gitignore`: cấu hình môi trường local. Web/API bind loopback, PostgreSQL và Redis nằm trên mạng nội bộ.
- `README.md` và `docs/`: hướng dẫn chạy, kiến trúc, quyết định và trạng thái roadmap.

### Kết quả xác minh

| Kiểm tra | Kết quả thực tế |
|---|---|
| `npm test` với Node 22.22.1 | 5/5 đạt. Bao gồm tạo ticket, cách ly hiển thị demo, phản hồi công khai, lưu/đọc lại, khôi phục dữ liệu lỗi và nguồn AI. |
| TypeScript 5.9.3 strict với `frontend/src/demo.ts` | Đạt với trình biên dịch có sẵn trên máy. |
| esbuild transform nguồn TS/TSX/JS/CSS | 16 tệp đạt kiểm tra cú pháp. Đây là transform theo tệp. |
| Parse JSON, Compose YAML và kiểm tra cổng DB/Redis | Đạt. Compose CLI chưa được chạy. |
| `npm install` | Bị lỗi ENOTFOUND khi phân giải registry.npmjs.org. Chưa tạo lockfile. |
| Frontend lint, typecheck toàn bộ, production build, Playwright và kiểm tra UI bằng trình duyệt | Chưa xác nhận vì chưa cài được các gói frontend. |
| Kiểm thử HTTP FastAPI, Ruff và Compose smoke | Chưa thực thi. Python hiện là Windows Store alias không chạy được, còn Docker CLI không có trong môi trường. |
| `git init -b main` | Từ chối quyền ghi thư mục .git. |

### Việc cần xác minh tiếp

Cài gói trên máy có quyền truy cập registry và tạo lockfile. Chạy lint, build, Playwright và kiểm tra trực quan giao diện. Xác minh Compose và API trên máy có Docker, chạy bộ kiểm thử Python, rồi cập nhật tiêu chí hoàn thành hai phase.

## 11/12/2026 · Hướng dẫn chỉnh sửa từng phân hệ

- Chủ dự án cho biết đã build local và xem giao diện Beta. Đây là kết quả do chủ dự án báo lại.
- Cập nhật `AGENTS.md` phiên bản 1.1 với bản đồ 12 route, vị trí mã hiện tại, hướng dẫn tiếp nhận yêu cầu theo module và cách xác minh khi chạm thành phần dùng chung.
- Lượt này kiểm tra tài liệu theo route và tệp nguồn hiện có. Thay đổi chỉ áp dụng cho hướng dẫn làm việc.

## Định hướng sản phẩm sau Beta

- Cập nhật `AGENTS.md` lên 1.2 và bổ sung `docs/PRODUCT_FLOWS.md`: ưu tiên Monitoring/Zabbix và Support/Zammad, hai luồng login, Customers có Create Customer/Import và Topology có đường tự dựng/import.
- Cập nhật phạm vi Phase 03–05 trong roadmap theo luồng và tiêu chí pilot. Thay đổi tài liệu, chưa triển khai các luồng này.

## Customers và Zabbix inventory trong Beta

- Thêm Create Customer, bộ chọn nguồn, xem trước và xác nhận import cho hồ sơ local. Dữ liệu được lưu theo hồ sơ trong trình duyệt và hiển thị ở Assets. Phiên Customer Portal mẫu giữ phạm vi Northstar.
- Zabbix hỗ trợ bộ host demo và JSON dạng phản hồi host.get. Bốn nguồn khác hiển thị planned. Re-import thay thế snapshot hiện tại của hồ sơ. Trạng thái agent và sức khỏe cụm hiển thị riêng.
- Xác minh: npm run lint đạt, npm test đạt 7/7, npm run build đạt với cảnh báo kích thước bundle. Playwright với Chromium đã có trên máy đạt cả 5 kịch bản, gồm tạo khách hàng, chọn nguồn planned, import demo lẫn JSON và giữ dữ liệu qua reload.
- Còn lại: API Zabbix trực tiếp, ánh xạ host group, xác thực backend, đồng bộ và lịch sử đồ thị theo phạm vi khách hàng.

## Pilot đăng nhập PostgreSQL và đọc Zabbix thật

- Backend thêm schema pilot, CLI cấp tenant/tài khoản, đăng nhập hai vai trò, phiên DB, kiểm tra scope và adapter Zabbix hạn chế theo một tenant/URL/host group.
- Frontend thêm hai trang login và Monitoring test/lưu kết nối, danh sách host, metric và đồ thị lịch sử. Compose có cấu hình pilot. Hướng dẫn nằm trong `docs/PILOT_SETUP.md`.
- Đã chạy: lint và build frontend đạt, 7/7 unit test đạt. Playwright báo thành công 7/7 kịch bản, gồm 2 kịch bản pilot với API mô phỏng. Parse Compose YAML đạt. Build có cảnh báo kích thước bundle.
- Còn xác minh backend tests, Compose runtime, PostgreSQL và Zabbix thật. Môi trường thực thi hiện tại thiếu Docker và Python khả dụng. Chưa có thông tin kết nối hệ thống Zabbix.

## Workspace xác thực mặc định ở dev

- Chuyển login và Monitoring từ preset pilot sang dev/build mặc định. Tách giao diện mẫu sang npm run dev:demo. Thay URL API nội bộ cho workspace, giữ nguyên bảng PostgreSQL. Người dùng đăng nhập lại sau khi cập nhật.
- Thêm cấu hình nhiều tenant Zabbix trong .env với endpoint, host group và token phía backend theo tenant. Giữ tương thích cấu hình một tenant cũ khi không khai báo danh sách mới. Thêm hướng dẫn docs/DEV_SETUP.md.
- Kết quả: build, lint, 7/7 unit test và 7/7 kịch bản Playwright đạt. Hai kịch bản workspace dùng API mô phỏng. Python và Docker vẫn thiếu trong môi trường thực thi, nên chưa chạy pytest/backend Compose hay kiểm tra Zabbix thật. Build còn cảnh báo kích thước một chunk.

## 11/12/2026 · Mở dev qua IP server

- Vite và Compose đọc `CSC_WEB_BIND_HOST` để bind web. Xác thực backend cho phép một origin HTTP trên IPv4 riêng khi bật `CSC_DEV_ALLOW_LAN_HTTP=1`. Hướng dẫn cấu hình nằm trong [DEV_SETUP.md](DEV_SETUP.md#truy-cập-dev-qua-ip-server).
- Lint, build và 7/7 unit test frontend đạt. Vite phục vụ HTML qua IP ngoài loopback ở cổng 5173, đồng thời proxy giữ đúng Origin khi chuyển request tới API mô phỏng. Chưa chạy pytest hoặc kiểm tra Compose và đăng nhập trên server.
