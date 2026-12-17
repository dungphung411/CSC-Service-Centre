# Chạy dev với PostgreSQL và Zabbix

Xem [README](../README.md#source) để chạy FastAPI và Vite trực tiếp trên Windows. Các lệnh Docker ở mục 2 dưới đây là lựa chọn chạy API trong container. Chỉ khởi động một API trên cổng 8000.

Dev mặc định mở màn hình đăng nhập thật. PostgreSQL lưu tenant, tài khoản, phiên và ánh xạ kết nối. CSC Service thiết lập Monitoring. Customer Portal đọc dữ liệu của tenant gắn với tài khoản đăng nhập. Khi chuyển sang môi trường thử nghiệm, dùng cùng bản code và điền cấu hình của môi trường đó trong `.env`; mỗi môi trường dùng database và thông tin xác thực của mình.

Vào **Settings → Zabbix → Customer**, nhập URL kết thúc bằng /api_jsonrpc.php và API Token chỉ đọc của khách hàng. Chọn **Load Host Groups → Host group → Test Connection → Save Connection**. Có thể nhập ID trực tiếp. Beta hỗ trợ một kết nối Zabbix cho mỗi khách hàng, IPv4 riêng trên cổng 80, 443, 8080 hoặc 8443. Ưu tiên HTTPS. Với HTTP, xác nhận mạng tin cậy trước khi gửi token. Mỗi nhóm trên cùng endpoint chỉ được lưu cho một khách hàng.

Khi nâng cấp, cài lại requirements và khởi động lại API. Token được mã hóa bằng khóa tạo tự động tại %USERPROFILE%\.csc-service-center\connections.key trên Windows hoặc /app/keys/connections.key trong volume connection-keys của Compose. Sao lưu khóa riêng và hạn chế quyền đọc. Khi đổi máy backend, khôi phục khóa hoặc nhập lại token. Legacy connections require re-entering the token in Settings.

## 1. Cấu hình .env ở thư mục gốc

Nếu chưa có `.env`, sao chép từ `.env.example`. Nếu đã khởi tạo volume PostgreSQL, giữ mật khẩu đang dùng cho volume đó.

```dotenv
CSC_WEB_PORT=5173
CSC_API_PORT=8000
CSC_APP_ORIGIN=http://localhost:5173
CSC_DB_PASSWORD=your-local-database-password
```

- `CSC_APP_ORIGIN` phải khớp URL frontend anh mở, gồm giao thức, host và cổng.

## 2. Chạy API và tạo tài khoản

```powershell
cd D:\Project\CSC-Service-Centre
docker compose -f docker-compose.dev.yml up -d --build api
docker compose -f docker-compose.dev.yml ps
docker compose -f docker-compose.dev.yml exec api python -m app.manage add-user service service@example.test
```

Đăng nhập **CSC Service → Customers → Add Customer**. Nhập tên, kiểm tra mã Customer ID tự gợi ý và chọn **Save customer**. Đánh dấu **Create Customer Portal login** nếu muốn tạo luôn tài khoản khách hàng. Có thể để trống cấu hình Zabbix tới khi cần Monitoring. Chỉ cần tạo tài khoản CSC Service ban đầu bằng CLI khi chưa có tài khoản.

## 3. Chạy frontend và thử hai portal

```powershell
cd D:\Project\CSC-Service-Centre\frontend
npm run dev
```

### Truy cập dev qua IP server

Nếu chạy trong LAN thử nghiệm, thêm hoặc sửa các dòng dưới đây trong `.env` ở thư mục gốc. Thay `192.168.10.20` bằng IPv4 riêng thực tế của server.

```dotenv
CSC_WEB_BIND_HOST=192.168.10.20
CSC_WEB_PORT=5173
CSC_APP_ORIGIN=http://192.168.10.20:5173
CSC_DEV_ALLOW_LAN_HTTP=1
```

Chạy lại `docker compose -f docker-compose.dev.yml up -d --build api` và khởi động lại Vite. Nếu chạy cả web bằng Compose, dùng `docker compose -f docker-compose.dev.yml up -d --build`. Mở `http://<IP-server>:5173` rồi chọn portal. Cổng API vẫn ở loopback. Chỉ dùng HTTP trong LAN dev tin cậy vì thông tin đăng nhập và cookie phiên truyền không mã hóa. Dùng HTTPS nếu truy cập qua mạng khác.

### Thử đăng nhập và Monitoring

1. Mở [CSC Service Login](http://localhost:5173/#/login/service). Mở **Settings → Zabbix**. Chọn tenant, nhập URL và group ID đã duyệt rồi bấm **Test Connection → Save Connection**.
2. Chọn host và metric số để xem đồ thị. Portal tự làm mới dữ liệu host và lịch sử mỗi 60 giây khi tab đang mở. Có thể bấm **Refresh** để cập nhật ngay.
3. Đăng xuất hoặc mở cửa sổ riêng. Vào [Customer Login](http://localhost:5173/#/login/customer) để kiểm tra dữ liệu của tenant đã gán.

Để chạy cả web bằng Compose, dùng `docker compose -f docker-compose.dev.yml up -d --build` và dừng Vite nếu trùng cổng web. Để xem bộ 12 màn hình dữ liệu mẫu độc lập, chạy `npm run dev:demo`.

Workspace đăng nhập thật có Overview, danh sách tenant và Monitoring. Mỗi tenant có một Zabbix endpoint/host group. Đồ thị đọc numeric item do Zabbix cung cấp. OIDC, cảnh báo chủ động và sức khỏe tổng hợp theo cụm thuộc roadmap tiếp theo.

[Hướng dẫn tích hợp Zammad](../Use-agent/README.md) gồm cấu hình Settings, gán Organization, chọn Group sản phẩm, thông báo và trả lời tự động.
