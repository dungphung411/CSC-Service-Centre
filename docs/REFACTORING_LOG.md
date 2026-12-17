# Nhật ký refactor ngày 17/12/2026

Mốc trước thay đổi là 0761ca5. Không đổi schema, volume, .env, dependency, routing sản phẩm hay trigger Zammad. Chưa commit, push hoặc triển khai.

## Thay đổi theo nhóm

1. Tách Support và client workspace, chuyển kiểm tra đầu vào, email, thống kê và xử lý logo ra file riêng. Giữ các route cũ. Giới hạn batch thống kê cho service, dùng lại bộ lọc và kiểm tra tổ chức.
2. Worker kiểm tra revision của rule và incident khi claim và resolve, kiểm tra ticket nội bộ đúng INC-ID, requester, group và organization rỗng. Cô lập lỗi từng incident. Timeout cần đối soát. Không gửi email thật trong kiểm thử.
3. Bỏ đọc lịch sử webhook cho Customer khi lấy trạng thái. Service chỉ cần một event cho cursor, quản trị vẫn xem mười. Chia sẻ history giữa trend và chi tiết, giới hạn song song, dừng đọc history khi tab ẩn và hủy GET lỗi thời trước khi gửi. Tải biểu đồ theo nhu cầu. Loại 9 dòng CSS host-resources không còn nơi sử dụng.
4. Thu hẹp Docker context cho secret, file khóa và cache. Cập nhật test cũ về logo, inventory, mapping sau lưu, thay login và bộ lọc Customer. Thêm kiểm tra batch. Xem [số đo](PERFORMANCE.md) và [giới hạn](TECHNICAL_AUDIT.md).

## Chạy local và kiểm thử

Từ thư mục gốc trên Windows với môi trường đã cài theo README, giữ DB và Redis test hiện có. Dùng hai cửa sổ PowerShell.

```powershell
node .\backend\local.mjs
```

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health/ready
npm --prefix .\frontend run dev
```

Mở địa chỉ CSC_APP_ORIGIN trong .env. Khi cần demo chạy npm --prefix .\frontend run dev:demo -- --port 5174. Dùng cấu hình test cô lập nếu bật automation.

```powershell
npm --prefix .\frontend run lint
npm --prefix .\frontend test
npm --prefix .\frontend run build
npm --prefix .\frontend run test:e2e
Push-Location backend
.\.venv\Scripts\python.exe -m ruff check app tests
.\.venv\Scripts\python.exe -m pytest -q
Pop-Location
```

## Rebuild và rollback

Các lệnh sau dành cho máy có Docker Compose v2, chưa chạy tại đây. Giữ cùng thư mục dự án, project name, file cấu hình và volume đã dùng. Sao lưu DB, khóa giải mã và giữ tag hoặc digest của hai image cũ trước khi cập nhật. Với PostgreSQL và Redis Compose đang healthy, cập nhật API trước web.

```powershell
docker compose config --quiet
docker compose build api web
docker compose up -d --wait --no-deps api
docker compose up -d --wait --no-deps web
docker compose ps
```

Kiểm tra readiness, đăng nhập hai vai trò và bốn thẻ sản phẩm. Nếu cần quay lại, dùng lại image web cũ trước rồi API cũ với cùng cấu hình. Nếu dùng source, sao lưu diff và các file mới rồi chạy lại từ cây sạch tại 0761ca5 với cùng cấu hình. Không ghi đè sửa đổi của người khác. Giữ nguyên dữ liệu, đối soát incident đang chờ xác minh trước khi bật lại worker. Không cần hạ schema.

## File đã sửa

- `AGENTS.md`
- `README.md`
- `Use-agent/README.md`
- `backend/.dockerignore`
- `backend/app/automation.py`
- `backend/app/support.py`
- `backend/app/support_sync.py`
- `backend/app/workspace_api.py`
- `backend/tests/test_automation.py`
- `backend/tests/test_support.py`
- `docs/ARCHITECTURE.md`
- `docs/BUILD_LOG.md`
- `docs/DECISIONS.md`
- `docs/ROADMAP.md`
- `frontend/.dockerignore`
- `frontend/src/charts.tsx`
- `frontend/src/customer-logo.tsx`
- `frontend/src/monitoring-chart.tsx`
- `frontend/src/styles.css`
- `frontend/src/support-sync.tsx`
- `frontend/src/workspace-customers.tsx`
- `frontend/src/workspace-monitoring.tsx`
- `frontend/src/workspace-operations.tsx`
- `frontend/src/workspace-overview.tsx`
- `frontend/src/workspace-support.tsx`
- `frontend/src/workspace.tsx`
- `frontend/tests/workspace.spec.ts`

## File mới

- `backend/app/customer_logo.py`
- `backend/app/support_mail.py`
- `backend/app/support_metrics.py`
- `backend/app/support_models.py`
- `docs/PERFORMANCE.md`
- `docs/TECHNICAL_AUDIT.md`
- `frontend/src/chart-engine.ts`
- `frontend/src/features/support/bell.tsx`
- `frontend/src/features/support/composer.tsx`
- `frontend/src/features/support/dashboard.tsx`
- `frontend/src/features/support/settings.tsx`
- `frontend/src/features/support/shared.tsx`
- `frontend/src/features/support/timeline.tsx`
- `frontend/src/features/support/types.ts`
- `frontend/src/use-metric-history.ts`
- `frontend/src/workspace-api.ts`
- `docs/REFACTORING_LOG.md`

Không xóa file nào. Các điểm vào hiện tại vẫn cần thiết để duy trì tương thích.
