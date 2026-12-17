# CSC Service Center · Beta v0.1

[Internal beta](#internal-beta) uses external PostgreSQL and Redis. The original full stack below is for development only.

## Internal beta

Run from the repository root on the Linux application host. Use the default docker-compose.yml with --env-file .env.prod. Never combine it with the dev file. Free ports 5173 and 8000 or change the beta ports before starting.

Before upgrading, save any environment-only monitoring tokens in Settings > Zabbix. Only encrypted credentials are read now. Legacy DNS endpoints need a supported private IPv4 endpoint.

1. Provision a dedicated PostgreSQL database and owner role (defaults csc_prod). Allow schema creation and alterations inside this database only. Deny access across dev and beta roles. The API initializes tables at startup. It does not create the database.
2. Provision a separate Redis instance with a named ACL user and password. Use rediss:// with trusted TLS where available and percent-encode credentials. A different logical DB index alone is insufficient. Restrict both services to the application network and verify the endpoints independently. The app cannot detect aliases for dev servers.
3. Terminate HTTPS at a trusted reverse proxy on the host forwarding to http://127.0.0.1:5173. Set CSC_PROD_APP_ORIGIN to the exact browser origin including any nonstandard port, without a trailing slash. Keep API on loopback.
4. Back up any existing database and its matching connection-keys volume before switching. The new project has independent keys. For migration, restore the matching keys before first startup or reconfigure integrations. Stop old automation before enabling the same integrations on beta. Use separate Zammad and Zabbix test targets in dev to avoid shared external writes.

~~~bash
umask 077
test -f .env.prod || cp .env.prod.example .env.prod
chmod 600 .env.prod
vi .env.prod
# Fill all blank settings. Single-quote passwords containing dollar signs.
beta() { docker compose --env-file .env.prod "$@"; }
beta config --quiet && beta up -d --build --wait --wait-timeout 180
beta ps
curl -fsS http://127.0.0.1:5173/health/ready
curl -fsS http://127.0.0.1:5173/api/v1/info
~~~

Expect web and api healthy, both checks true and mode beta. On a fresh DB run `beta exec api python -m app.manage add-user service admin@example.test` once with your own email. Verify both login routes via HTTPS and customer isolation before inviting users. Use `beta logs --tail=100 api web` for diagnosis and `beta stop` to stop. Preserve database and keys together through upgrades. Validate restore before go-live.

[Windows từ source](#source) dùng PostgreSQL và Redis có sẵn. [Development Docker Compose trên server](#compose) dùng các dịch vụ đi kèm.

<a id="source"></a>

[Hướng dẫn tích hợp Zammad](Use-agent/README.md) gồm cấu hình Settings, gán Organization, chọn Group sản phẩm, thông báo và trả lời tự động.

## 1. Chạy từ source trên Windows

Cần Python 3.12, Node.js 22.18+ thuộc nhánh 22 hoặc Node.js 24+ và npm. Mở hai cửa sổ PowerShell tại thư mục gốc repo, ví dụ **D:\Project\CSC-Service-Centre**.

### 1.1. Cấu hình kết nối trong .env

Mở file ở thư mục gốc. Nếu chưa có, sao chép từ .env.example.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Thay thông tin mẫu bằng địa chỉ PostgreSQL và Redis mà máy Windows truy cập được.

```dotenv
CSC_DB_HOST=db.example.internal
CSC_DB_PORT=5432
CSC_DB_NAME=csc
CSC_DB_USER=csc
CSC_DB_PASSWORD='your-database-password'
CSC_REDIS_URL=redis://redis.example.internal:6379/0

CSC_API_PORT=8000
CSC_WEB_BIND_HOST=127.0.0.1
CSC_WEB_PORT=5173
CSC_APP_ORIGIN=http://localhost:5173
```

CSC_DB_HOST chỉ chứa IP hoặc hostname. Backend tự tạo các bảng còn thiếu trong database đã chọn. Tài khoản PostgreSQL cần quyền tạo bảng khi khởi tạo và quyền đọc ghi dữ liệu. Giữ .env ngoài Git.

### 1.2. Chạy backend ở Terminal A

Cài Python virtualenv và thư viện lần đầu.

```powershell
py -3.12 -m venv .\backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r .\backend\requirements-dev.txt
```

Mỗi lần chạy FastAPI, dùng lệnh sau và giữ terminal mở.

```powershell
node .\backend\local.mjs
```

Mở [kiểm tra kết nối](http://127.0.0.1:8000/health/ready). Khi kết nối thành công, cả postgres và redis đều trả về true.

<a id="demo"></a>

### 1.3. Chạy frontend ở Terminal B

Cài thư viện lần đầu hoặc khi package-lock.json thay đổi.

```powershell
npm --prefix .\frontend ci
```

Chạy giao diện đăng nhập.

```powershell
npm --prefix .\frontend run dev
```

Mở [CSC Service](http://localhost:5173/#/login/service) hoặc [Customer Portal](http://localhost:5173/#/login/customer). Địa chỉ trình duyệt phải khớp CSC_APP_ORIGIN. Sau khi sửa .env, khởi động lại backend và frontend.

Nếu chỉ xem [demo dữ liệu mẫu](http://127.0.0.1:5174/#/overview), bỏ qua mục 1.1 và 1.2. Sau khi cài thư viện frontend, chạy lệnh sau.

```powershell
npm --prefix .\frontend run dev:demo -- --host 127.0.0.1 --port 5174
```

**Kết nối Zabbix từ giao diện**. Vào **Settings → Zabbix → Customer**, nhập URL kết thúc bằng /api_jsonrpc.php và API Token chỉ đọc của khách hàng. Chọn **Load Host Groups → Host group → Test Connection → Save Connection**. Có thể nhập ID trực tiếp. Beta hỗ trợ một kết nối Zabbix cho mỗi khách hàng, IPv4 riêng trên cổng 80, 443, 8080 hoặc 8443. Ưu tiên HTTPS. Với HTTP, xác nhận mạng tin cậy trước khi gửi token. Mỗi nhóm trên cùng endpoint chỉ được lưu cho một khách hàng. Khi nâng cấp, chạy lại lệnh pip ở mục 1.2 để cài cryptography.

Monitoring → Hosts → chọn host để xem CPU, RAM, dung lượng, VM, LXC, quorum, IP node và lưu lượng theo interface. Bấm số liệu để xem lịch sử. Dữ liệu phụ thuộc template Zabbix Proxmox VE by HTTP và các item net.if.in/out. Dấu gạch ngang thể hiện thiếu mẫu hoặc item không được hỗ trợ.

<a id="compose"></a>

## 2. Dev only | Build và chạy toàn bộ bằng Docker Compose trên server

Dùng Linux có Docker Engine và Compose v2 hỗ trợ `--wait`. Chạy trong thư mục gốc của bản checkout cần kiểm tra. Chỉ dùng `docker-compose.dev.yml` cho server. Dockerfile frontend chạy `npm ci`, build TypeScript/Vite rồi phục vụ `dist` bằng Nginx. Dockerfile backend cài dependencies từ `requirements.txt` và chạy Uvicorn. Source được đóng gói trong image.

### 2.1. Chuẩn bị môi trường

```bash
docker compose -f docker-compose.dev.yml version
test -f .env || cp .env.example .env
chmod 600 .env
vi .env
```

Đặt mật khẩu DB riêng cho server và cấu hình origin theo URL thực tế. Mặc định web lắng nghe `127.0.0.1:5173` trên server. Để thử từ máy Windows, mở tunnel ở PowerShell bằng `ssh -L 5173:127.0.0.1:5173 user@server` với tài khoản và địa chỉ server phù hợp. Giữ tunnel mở và truy cập [CSC Service](http://localhost:5173/#/login/service). Nếu dùng reverse proxy HTTPS trên server, chuyển tiếp tới web và đặt `CSC_APP_ORIGIN` bằng origin HTTPS công khai. Xem [cấu hình LAN dev](docs/DEV_SETUP.md) khi cần truy cập qua IP nội bộ.

### 2.2. Build và kiểm tra

```bash
docker compose -f docker-compose.dev.yml config --quiet
docker compose -f docker-compose.dev.yml build
docker compose -f docker-compose.dev.yml up -d --wait --wait-timeout 180
docker compose -f docker-compose.dev.yml ps
curl -fsS http://127.0.0.1:8000/health/ready
curl -fsS http://127.0.0.1:5173/health/ready
```

Hai lệnh curl dùng cổng mặc định. Lệnh đầu kiểm tra API trực tiếp, lệnh sau đi qua Nginx. Kiểm tra cả bốn service healthy. PostgreSQL và Redis chỉ mở trong mạng Docker. API dùng `postgres:5432` và `redis://redis:6379/0`.

### 2.3. Khởi tạo lần đầu và cập nhật

```bash
docker compose -f docker-compose.dev.yml exec api python -m app.manage add-user service service@example.test
```

Đăng nhập **CSC Service → Customers → Add Customer**. Nhập tên, kiểm tra mã Customer ID tự gợi ý và chọn **Save customer**. Đánh dấu **Create Customer Portal login** nếu muốn tạo luôn tài khoản khách hàng. Có thể để trống cấu hình Zabbix tới khi cần Monitoring. Chỉ cần tạo tài khoản CSC Service ban đầu bằng CLI khi chưa có tài khoản.

Khi cập nhật code, chạy lại mục 2.2 với bản checkout mới. Sau này CI/CD có thể dùng các bước kiểm tra cấu hình, build, chờ healthy và kiểm tra HTTP làm điều kiện phát hành. Khởi tạo tài khoản là thao tác một lần, tách khỏi pipeline.

```bash
docker compose -f docker-compose.dev.yml logs --tail=100 web api postgres redis
docker compose -f docker-compose.dev.yml stop
```

### Xử lý lỗi thường gặp

| Hiện tượng | Cách kiểm tra |
|---|---|
| npm báo thiếu `package.json` | Chạy từ root với `--prefix ./frontend`, hoặc chạy trực tiếp trong `frontend` với `npm run dev` |
| Không thấy login hoặc thấy dữ liệu mẫu | Kiểm tra tab và cổng. Demo dùng 5174 theo hướng dẫn, workspace dùng 5173 |
| Login trả 403 | So sánh URL trình duyệt với `CSC_APP_ORIGIN`, kiểm tra hostname, scheme và port |
| API không khởi động hoặc readiness 503 | Kiểm tra log API, cấu hình PostgreSQL và Redis trong .env |
| Web trả 502 sau khi thay container API | Kiểm tra API healthy, sau đó chạy `docker compose -f docker-compose.dev.yml restart web` để Nginx phân giải lại tên service |
| Vite báo cổng đang dùng | Dừng web Compose hoặc tiến trình Vite cũ đang chiếm cổng |

[Kiến trúc](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Quyết định kỹ thuật](docs/DECISIONS.md) · [Nhật ký kiểm thử](docs/BUILD_LOG.md)


## 2026-12-16 · Zammad manual mapping

Manage Zammad access in Settings → User. The sole Service account receives initial access. If several Service accounts exist without an administrator, all must select the same initial administrator. Keep at least one administrator. See Use-agent/README.md.

## Kiểm tra sau refactor Support và Monitoring

Giữ nguyên .env, PostgreSQL và Redis đang dùng. Không cần tạo lại tài khoản hay mapping. Xem [nhật ký thay đổi và rollback](docs/REFACTORING_LOG.md), [số đo](docs/PERFORMANCE.md) và [phạm vi kiểm tra](docs/TECHNICAL_AUDIT.md). Khi cập nhật từng phần, đưa API mới lên trước web để hỗ trợ truy vấn thống kê theo nhóm.

## Tệp đính kèm khi trả lời ticket

Mở **Support → Ticket → Reply** hoặc **Internal note**, chọn **Attach File** hoặc kéo thả. Mỗi lần gửi tối đa 5 file, tổng 10 MiB. Tệp TXT, CSV và LOG dùng UTF-8. Kiểm tra người nhận trước khi gửi. Nếu timeout, Refresh và đối chiếu hội thoại trên Zammad trước khi thử lại. Tệp chưa gửi sẽ mất khi rời ticket.

Cập nhật cả api và web để áp dụng giới hạn Nginx mới. Không cần migration. Nếu có reverse proxy ngoài, cho phép request JSON tới 15 MiB để chứa Base64. Xem [hướng dẫn Support](Use-agent/README.md).
