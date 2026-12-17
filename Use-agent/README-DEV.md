# CSC Service Centre — Chạy dev

Môi trường dev dùng PostgreSQL để lưu tài khoản, tenant và phiên đăng nhập. Monitoring lấy danh sách host và lịch sử metric từ Zabbix theo host group đã cấu hình cho từng tenant. Giao diện Beta với 12 phân hệ và dữ liệu mẫu có lệnh chạy riêng.

## Khởi động môi trường dev

Cần Docker với Linux containers, Docker Compose v2 và Node.js 22.18+ trong dòng 22 hoặc Node.js 24+ nếu chạy frontend bằng Vite.

Từ thư mục gốc, điền thông tin PostgreSQL và Redis ngoài theo [hướng dẫn](../docs/DEV_SETUP.md). Cấu hình Zabbix trong Settings.

```powershell
if (-not (Test-Path .env.dev)) { Copy-Item .env.dev.example .env.dev }
# Hoàn tất cấu hình .env.dev trước khi chạy Compose.
docker compose --env-file .env.dev -f docker-compose.dev.yml config --quiet
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build api
docker compose --env-file .env.dev -f docker-compose.dev.yml ps
Invoke-RestMethod http://127.0.0.1:8000/health/ready
```

Tạo tenant và hai tài khoản nếu chưa có. Thay `customer-a` bằng slug đã khai báo trong cấu hình Zabbix. CLI yêu cầu nhập mật khẩu trong terminal.

```powershell
docker compose --env-file .env.dev -f docker-compose.dev.yml exec api python -m app.manage add-tenant customer-a "Customer A"
docker compose --env-file .env.dev -f docker-compose.dev.yml exec api python -m app.manage add-user service service@example.test
docker compose --env-file .env.dev -f docker-compose.dev.yml exec api python -m app.manage add-user customer customer@example.test --tenant customer-a
```

```powershell
Set-Location frontend
npm install
npm run dev
```

## Kiểm tra hai portal

1. Đăng nhập bằng tài khoản service. Trong **Monitoring**, chọn tenant, nhập URL và group ID đã cấu hình, bấm **Test Connection** rồi **Save Connection**. Chọn host và metric dạng số để xem biểu đồ. [CSC Service Login](http://localhost:5173/#/login/service)
2. Đăng xuất hoặc mở cửa sổ riêng và đăng nhập bằng tài khoản customer. Kiểm tra danh sách host và biểu đồ của tenant đã gán cho tài khoản. [Customer Login](http://localhost:5173/#/login/customer)

Các URL trên dùng cổng mặc định. Để chạy cả web bằng Compose, dùng `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build` từ thư mục gốc và dừng Vite nếu trùng cổng.

## Mở giao diện Beta với dữ liệu mẫu

Từ thư mục `frontend`, chạy `npm install` nếu cần rồi chạy `npm run dev:demo`. [Giao diện Beta](http://localhost:5173) · [Hướng dẫn các luồng demo](README.md)
