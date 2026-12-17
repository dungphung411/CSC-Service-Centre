# Build log

## 14/12/2026 — Support và Settings Zammad

Thêm backend/app/support.py, zammad.py, cấu hình PostgreSQL và frontend/src/workspace-support.tsx. Xem Use-agent/README.md để thiết lập. Build và lint frontend, Ruff, 22 pytest, 7 unit test và 4 Playwright workspace đạt. Có cảnh báo kích thước bundle. Kiểm tra mã hóa dùng khóa tạm, các bài kiểm tra nghiệp vụ dùng API mô phỏng. Chưa kiểm tra Compose, PostgreSQL và Zammad thật. Cần xác minh quyền, hai tổ chức và kênh email trên server pilot.

## 14/12/2026 — Monitoring Proxmox

Thêm host-summary.tsx, nối workspace-monitoring và bổ sung IP, trạng thái item, ưu tiên metric tổng hợp trong zabbix.py và workspace_api.py. Build, lint, Ruff, 16 pytest và 3 Playwright workspace đạt. Có cảnh báo chunk lớn. Dữ liệu thử dùng API mô phỏng. Cần đối chiếu key, đơn vị và IP với cụm thật.

## 14/12/2026 — Monitoring theo khách hàng

Thêm chọn nhóm Zabbix qua API, lưu token mã hóa và volume khóa cho Compose. Kiểm tra đạt 16 pytest, Ruff, lint, build và 3 Playwright workspace dùng API mô phỏng. Build cảnh báo kích thước chunk. Chưa cài được cryptography trong môi trường kiểm thử, cần xác minh mã hóa, ghi và đọc lại trên PostgreSQL cùng Zabbix thật và chạy Compose.

## 14/12/2026 — Windows dùng database có sẵn

Rút gọn README và cập nhật .env.example, backend/local.mjs, app/main.py, app/workspace_db.py. API và readiness dùng chung cấu hình PostgreSQL. Kiểm tra truyền host, port và Redis URL với cấu hình mẫu qua mô phỏng tiến trình Python và git diff --check đạt. Chưa kiểm tra kết nối thật do thiếu Python khả dụng.

## 14/12/2026 — Build local Windows và đóng gói Beta

README tách Windows source và server Compose. Thêm backend/local.mjs và docker-compose.local.yml. Dockerfile frontend sử dụng npm ci, hai .dockerignore loại file môi trường và log, web kiểm tra readiness qua Nginx. Đã kiểm tra cú pháp Node, mô phỏng gọi Uvicorn và CLI với .env.example, parse YAML hai file, kiểm tra liên kết README và git diff --check. Cần chạy Compose config, build container và kiểm tra DB/API thực tế trên máy có Docker và Python 3.12.

## 14/12/2026 — Sidebar Beta và Overview

- Dùng chung sidebar 12 mục cho CSC Service workspace và demo. Workspace mở Overview theo mặc định, hiển thị danh sách tenant và liên kết sang đúng khách hàng trong Monitoring. Support và các route chờ tích hợp có màn hình Maintenance. Demo giữ thao tác tạo khách hàng, nhập inventory, xem cảnh báo, tạo và phản hồi ticket.
- Thêm ảnh minh họa Overview và chỉ hiện lịch sử mẫu khi xem toàn bộ fleet. Workspace hiển thị số tenant và kết nối đã lưu từ API, cùng trạng thái chờ Zammad cho số ticket.
- Đạt lint, 7/7 unit test, typecheck và build production. Build còn cảnh báo kích thước chunk. Chromium chạy đạt 7/7 luồng Playwright, với hai luồng workspace dùng API mô phỏng. Kiểm tra thêm bản build có 12 link và trang Support Maintenance, cũng như Overview ở 1440 px và 390 px.
- Chưa chạy Compose trên máy làm việc hoặc kết nối PostgreSQL/Zabbix/Zammad thật. Dữ liệu cần để chạy pilot được liệt kê trong `docs/PRODUCT_FLOWS.md`.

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

Customers · 14/12/2026. Đã thêm form Add Customer và POST /api/v1/workspace/tenants. Lint, build, 7 unit test và 3 Playwright workspace đạt với API mô phỏng. Build cảnh báo chunk lớn. Chưa chạy pytest, Compose và kiểm tra ghi PostgreSQL thật do thiếu runtime.

## 2026-12-14 · Workspace settings

Added browser preferences scoped to CSC Service accounts, shared navigation translations and monitoring defaults. Persisted the last validated Zammad catalog alongside encrypted connection settings. Added reload coverage for organization mapping, groups, notifications, acknowledgement, language and theme.


## 2026-12-16 · Zammad manual mapping

Phase 05 A and partial B/C. Changed backend/app/{support,zammad,workspace_db}.py, backend/tests/test_support.py, frontend/src/{workspace-support.tsx,workspace-customers.tsx,styles.css}, docker-compose.yml and project docs. 33 pytest passed with a Starlette deprecation warning. Targeted Ruff passed. Frontend ESLint clean, seven existing tests passed, production build passed with a chunk above 500 kB. Edge closed during Playwright launch and Chrome was unavailable. No Docker CLI, live Zammad, DB migration or restart verification. Recheck on isolated infrastructure before release.

## 2026-12-16 · Zammad access

Backend changes in manage.py, workspace_db.py, workspace_api.py, support.py and test_support.py. Updated workspace-support.tsx, Compose and access docs. 42 backend tests, targeted Ruff, frontend lint, 7 frontend tests and production build passed. Browser, PostgreSQL migration and Compose runtime unverified.

## 2026-12-16 · Customers and Support

Customer profile, login, inventory and Support state filters. 45 backend tests and 7 frontend tests passed, Ruff, ESLint and production build passed. Chromium with intercepted fixture APIs checked four KPIs, login navigation, custom state and a single queue selector at 1440 and 390 px. Live database changes, Zabbix and Zammad not verified.

## 2026-12-16 · Ticket overview

Support overview and simplified ticket detail. 47 backend tests, Ruff, production build, ESLint and 7 frontend tests passed. Chromium fixture checks at 1440 and 390 px verified overview totals, customer selection, state navigation and detail without Phase and Routing. Live Zammad counts remain unverified.

## 2026-12-16 · Product lines

Support Active queue, product group dashboard and optional Zammad tag filter. 50 backend and 7 frontend tests passed, Ruff, ESLint and production build passed. Chromium fixture checks at 1440 and 390 px covered group selection, tag, All lines and horizontal overflow. Live routing, search and token scope unverified.

## 2026-12-16 Support

Added signed webhook receiver, refresh controls, product panel styling, follow-up indicators and SLA countdown. Live delivery still requires a reachable CSC endpoint and Zammad trigger configuration.

## 2026-12-16 Incidents and Settings

Added service-only incident register, manual reporting, scoped Zabbix problem import, revision checks, history, resolution notes and organization-checked Zammad links. Startup adds workspace_incidents. Settings > User lists accounts and creates service and customer logins using existing CSC support administrator privileges.

## 2026-12-16 Incident automation

Added per-customer, opt-in polling, maintenance suppression, verified recovery and separate internal Zammad ticket tracking. Notify customer opens a blank public form. Supersedes the previous incident title prefill. See Use-agent/README.md for trigger exclusions and rollout checks.

## 2026-12-17 · Support và Monitoring

Đã kiểm tra typecheck, ESLint, Ruff, build production, 78 test backend, 11 unit test frontend và 12 test Chromium với dữ liệu giả lập. Máy thiếu Docker CLI. Chưa kiểm chứng trên hệ thống thật. Xem [kết quả đo](PERFORMANCE.md) và [nhật ký refactor](REFACTORING_LOG.md).

## 2026-12-17 · Phase 05 · Reply attachments

Backend support.py, support_models.py, support_mail.py, zammad.py và test_support.py. Frontend workspace-support.tsx, composer.tsx, timeline.tsx, workspace.spec.ts và nginx.conf. Tái sử dụng upload, xác minh nội dung cơ bản, tách file nháp theo kênh và cảnh báo khi mất xác nhận. Không đổi DB. Đã qua 82 pytest, Ruff, 11 unit test frontend, ESLint, typecheck, build và 13 Playwright Chromium với mock. Chưa chạy Docker hoặc gửi mail thật. Xác minh Nginx, Zammad và hộp thư thử trên staging trước phát hành. Rollback cả web và api cùng phiên bản trước.


## 2026-12-17 | Internal beta containers

Phase 01/08. Added docker-compose.prod.yml, .env.prod.example, ignore exception, backend runtime validation in runtime.py, main.py and manage.py, test_health.py and README instructions. 88 pytest passed (one deprecation warning), scoped Ruff passed, frontend build passed, YAML services and template variables checked with js-yaml. Docker CLI unavailable. No live connections or migration.

## 2026-12-17 | Default beta deployment

Default Compose switched to external beta. Bundled services moved to docker-compose.dev.yml. Updated local overlay, env template, README and dev guides. Removed environment fallback in workspace_api and zabbix. Replaced legacy tests with encrypted binding and missing-token checks in test_workspace. 88 passed, one warning. Scoped Ruff, YAML structure and diff checks passed. Docker unavailable. No live migration.
