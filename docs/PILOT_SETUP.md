# Chạy thử đăng nhập và Monitoring với Zabbix

Pilot chạy cục bộ và có hai màn hình đăng nhập. PostgreSQL lưu tài khoản, vai trò, phạm vi khách hàng và phiên đăng nhập. Tạo tài khoản qua CLI, mật khẩu được băm bằng scrypt. Portal CSC cấu hình kết nối còn Portal khách đọc Monitoring của tổ chức được cấp quyền. Pilot dùng một tenant, một URL Zabbix và một host group được duyệt cho dữ liệu giám sát. Workspace demo có chế độ riêng.

## 1. Điền cấu hình

Tại thư mục dự án, tạo `.env.pilot` từ `.env.example`. Nếu đã có database Compose dùng chung volume hiện tại, dùng đúng mật khẩu PostgreSQL đã cấu hình. Với volume mới, đặt mật khẩu riêng. Chỉnh các biến sau bằng giá trị môi trường của anh.

```dotenv
CSC_MODE=pilot
CSC_PILOT_ORIGIN=http://localhost:5173
CSC_ZABBIX_ALLOWED_URL=https://zabbix.example/api_jsonrpc.php
CSC_ZABBIX_TENANT_SLUG=pilot-customer
CSC_ZABBIX_GROUP_ID=17
CSC_ZABBIX_API_TOKEN=
CSC_ZABBIX_ALLOW_HTTP=0
```

- `CSC_PILOT_ORIGIN` phải trùng địa chỉ frontend anh mở trong trình duyệt, kể cả cổng. Nếu dùng `http://127.0.0.1:5173`, đổi giá trị tương ứng. Dùng HTTPS khi trình duyệt truy cập qua mạng.
- Điền `CSC_ZABBIX_API_TOKEN` trong file cấu hình local. Dùng token của tài khoản có quyền đọc host group pilot, cho phép `host.get`, `item.get` và `history.get`. Backend giữ token và chỉ gửi tới đúng URL đã duyệt.
- URL có thể dùng IP hoặc domain mà máy chạy **container API** truy cập được. Nếu Zabbix nằm dưới thư mục như `/zabbix`, giữ đầy đủ đường dẫn `/zabbix/api_jsonrpc.php`. HTTPS xác minh chứng chỉ và tên máy chủ. Với HTTP trên mạng thử nghiệm, chỉ bật `CSC_ZABBIX_ALLOW_HTTP=1` khi dùng **IP IPv4 riêng** và chấp nhận token đi qua kết nối HTTP.
- Chọn host group thử nghiệm có từ 1 đến 100 host nhìn thấy bằng token đó. `CSC_ZABBIX_GROUP_ID` nhận ID số của group, còn tenant slug sẽ dùng lại khi tạo khách hàng.

## 2. Khởi động backend và tạo người dùng

```powershell
cd D:\Project\CSC-Service-Centre
docker compose --env-file .env.pilot up -d --build api
docker compose --env-file .env.pilot ps
docker compose --env-file .env.pilot exec api python -m app.manage add-tenant pilot-customer "Pilot Customer"
docker compose --env-file .env.pilot exec api python -m app.manage add-user service service@example.test
docker compose --env-file .env.pilot exec api python -m app.manage add-user customer customer@example.test --tenant pilot-customer
```

Thay `pilot-customer` bằng slug trong cấu hình. Hai lệnh `add-user` sẽ hỏi mật khẩu trong terminal. Schema được khởi tạo lúc API pilot khởi động. Các hồ sơ demo cũ nằm trong bộ nhớ trình duyệt và tách với tài khoản pilot.

Có thể xem API từ máy chạy Docker:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/v1/info
docker compose --env-file .env.pilot logs --tail=80 api
```

## 3. Chạy dev và kiểm tra hai portal

```powershell
cd D:\Project\CSC-Service-Centre\frontend
npm install
npm run dev -- --host localhost --port 5173 --strictPort
```

1. Mở [CSC Service Login](http://localhost:5173/?workspace=pilot#/login/service). Đăng nhập bằng tài khoản service.
2. Trong **Monitoring**, chọn khách hàng vừa thêm. Nhập URL API và group ID đúng với cấu hình backend. Chọn **Test Connection** để xem phiên bản và host, rồi **Save Connection**.
3. Chọn host → mục **Metric history** → chọn metric số và khoảng thời gian. Khung đồ thị đọc dữ liệu đã lưu trong Zabbix. Portal làm mới mỗi 60 giây khi tab mở và có nút **Refresh**.
4. Đăng xuất hoặc mở cửa sổ riêng, rồi vào [Customer Login](http://localhost:5173/?workspace=pilot#/login/customer) bằng tài khoản customer. Kiểm tra xem được host và đồ thị của khách đã gán. Phần cấu hình kết nối dành cho CSC Service.

Nếu chạy luôn web bằng Docker, dùng `docker compose --env-file .env.pilot up -d --build` thay cho Vite và giữ cùng origin đã khai báo. Khi thử qua Compose, dừng Vite nếu nó đang giữ cổng web.

## Phạm vi pilot

Đồ thị đọc metric số sẵn có trên host Zabbix, tối đa 200 metric và 500 điểm gần nhất cho truy vấn đã chọn. Nếu group có host cluster hoặc node với các metric Proxmox/Ceph, chúng sẽ xuất hiện theo dữ liệu Zabbix cung cấp. Agent availability phản ánh interface agent chính, còn sức khỏe tổng hợp, webhook, job nền và đồng bộ liên tục nằm ở mốc sau. Ticket thật, OIDC và phân quyền nhân viên theo danh sách khách hàng cũng thuộc các mốc sau.

Tài liệu API dùng đối chiếu gồm [Zabbix API 7.4](https://www.zabbix.com/documentation/7.4/en/manual/api), [host.get](https://www.zabbix.com/documentation/7.4/en/manual/api/reference/host/get), [item.get](https://www.zabbix.com/documentation/7.4/en/manual/api/reference/item/get) và [history.get](https://www.zabbix.com/documentation/7.4/en/manual/api/reference/history/get).
