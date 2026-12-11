# CSC Service Center Beta v0.1

Portal demo cho đội vận hành CSC và khách hàng. Dữ liệu mẫu mô phỏng Proxmox VE, Ceph, Linux/Windows, sự cố và yêu cầu hỗ trợ.

## Mở giao diện demo

Yêu cầu Node.js 22.18+ trong dòng 22 hoặc Node.js 24+. Lần cài đầu cần truy cập npm registry.

```powershell
cd D:\Project\CSC-Service-Centre\frontend
npm install
npm run dev
```

Mở [http://localhost:5173](http://localhost:5173). Chọn **Apex Manufacturing** từ Overview hoặc Customers, mở **Proxmox node unreachable**, xác nhận cảnh báo, rồi đi đến incident và ticket liên kết. Nút **AI Assistant** cho phép hỏi về tình trạng mẫu và mở nguồn tham chiếu. Menu **CSC Engineer** ở góc trên bên phải mở lựa chọn **Northstar Customer** để xem portal khách hàng.

Phần frontend đọc dữ liệu mẫu ngay trong trình duyệt. Ticket, trạng thái ticket, phản hồi và theme được lưu trong bộ nhớ cục bộ của trình duyệt. Xác nhận cảnh báo, đọc thông báo và lịch sử AI chỉ tồn tại trong phiên mở trang. Hai portal sử dụng danh tính mẫu, với Northstar làm khách hàng demo. Chỉ đưa dữ liệu giả lập vào Beta này.

## Thử Create Customer và Import từ Zabbix

Trong portal CSC Engineer, mở **Customers → Create Customer**, nhập tên và site rồi bấm **Save customer**. Từ hồ sơ vừa tạo, chọn **Import → Zabbix → Demo inventory → Preview hosts**, xác nhận import và mở tab **Assets**. Có thể tải lại trang để kiểm tra dữ liệu đã lưu. Import chỉ áp dụng với hồ sơ tự tạo và thay thế snapshot nhập trước đó của hồ sơ đã chọn.

Để thử tệp thật về định dạng nhưng dùng dữ liệu giả lập, chọn **Zabbix host.get JSON file** và nạp phản hồi JSON cục bộ, tối đa 100 host và 1 MB. Ví dụ:

```json
{
  "jsonrpc": "2.0",
  "result": [
    {
      "hostid": "12001",
      "host": "pve-lab-01",
      "name": "Proxmox lab",
      "status": "0",
      "interfaces": [{"type": "1", "main": "1", "available": "1"}]
    }
  ],
  "id": 1
}
```

Beta đọc hostname và trạng thái interface Zabbix agent chính nếu có. Sức khỏe tổng thể của cụm tiếp tục hiển thị Unknown cho đến khi có dữ liệu giám sát phù hợp. File được đọc ở trình duyệt và dùng dữ liệu đã ẩn thông tin định danh hoặc dữ liệu giả lập. Bộ chọn có Proxmox VE API, VMware vCenter, Prometheus và Custom REST API ở trạng thái **planned**. Kết nối trực tiếp, đồng bộ định kỳ và biểu đồ từ dữ liệu thật nằm trong [pilot Monitoring](docs/PRODUCT_FLOWS.md).

## Chạy đủ dịch vụ local

Yêu cầu Docker Engine ở chế độ Linux containers và Docker Compose v2. Sao chép `.env.example` thành `.env` và đặt mật khẩu PostgreSQL riêng ở `CSC_DB_PASSWORD`. Cổng web và API có thể chỉnh trong file này. PostgreSQL và Redis truy cập qua mạng nội bộ của Compose.

```powershell
cd D:\Project\CSC-Service-Centre
Copy-Item .env.example .env
# Đặt CSC_DB_PASSWORD trong .env trước khi chạy.
docker compose config --quiet
docker compose up -d --build
docker compose ps
Invoke-RestMethod http://127.0.0.1:8000/health/live
Invoke-RestMethod http://127.0.0.1:8000/health/ready
Invoke-RestMethod http://127.0.0.1:8000/api/v1/info
```

Mở [http://127.0.0.1:5173](http://127.0.0.1:5173) khi dùng cổng mặc định. `/health/ready` trả 503 khi PostgreSQL hoặc Redis chưa sẵn sàng. Có thể kiểm tra readiness từ **Settings → Check local API**.

Xem log và dừng môi trường local, giữ lại volumes:

```powershell
docker compose logs --tail=80
docker compose stop
```

Beta chưa có schema ứng dụng trong PostgreSQL. Fixtures frontend được nạp khi mở trang lần đầu nên không có bước migration hoặc seed DB ở mốc này.

## Kiểm thử

Frontend:

```powershell
cd D:\Project\CSC-Service-Centre\frontend
npm install
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Backend với Python 3.12:

```powershell
cd D:\Project\CSC-Service-Centre\backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements-dev.txt
.\.venv\Scripts\python -m ruff check .
.\.venv\Scripts\python -m pytest
```

Xem [roadmap](docs/ROADMAP.md), [kiến trúc](docs/ARCHITECTURE.md), [quyết định kỹ thuật](docs/DECISIONS.md) và [kết quả kiểm tra thực tế](docs/BUILD_LOG.md).

## Pilot đăng nhập và Zabbix thật

Dùng [hướng dẫn chạy pilot](docs/PILOT_SETUP.md) để cấu hình endpoint/token, tạo hai tài khoản PostgreSQL và thử đọc host, metric và biểu đồ trực tiếp từ Zabbix. Frontend dev dùng tham số `?workspace=pilot` để mở màn hình pilot.
