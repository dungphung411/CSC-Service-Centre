# Đo hiệu năng trên Windows

So sánh 0761ca5 và cây làm việc ngày 17/12/2026. Số liệu build là đầu ra Vite production, kB thập phân. Dấu phẩy biểu thị phần thập phân.

| Metric | Before | After | Improvement |
|---|---|---|---|
| Frontend source structure | 27 file, 4715 dòng | 37 file, 4772 dòng | Support tách theo trách nhiệm, thêm 57 dòng |
| Largest frontend file | workspace-support.tsx 980 | styles.css 632 | Giảm 348 dòng ở file lớn nhất. TicketCenter còn 254 dòng trong file gốc |
| Largest backend file | support.py 831 | support.py 619 | Giảm 212 dòng |
| Duplicate code | 0 khối | 0 khối | Không đổi |
| Frontend bundle size, JS ban đầu | 817,17 kB | 325,96 kB | Giảm 60,1% |
| JS ban đầu gzip | 269,06 kB | 103,02 kB | Giảm 61,7% |
| Tổng JS gồm biểu đồ | 817,17 kB | 817,51 kB | Tăng 0,34 kB |
| Tổng CSS | 63,62 kB | 63,03 kB | Giảm 0,59 kB |
| API requests per dashboard load, toàn màn hình | Not Measured | Not Measured | Not Measured |
| Gọi handler thống kê, fixture 4 nhóm | 5 | 2 | Giảm 60% |
| Lượt gọi client Zammad cho thống kê | 21 | 18 | Giảm 3 lần đọc catalog, giữ 16 search |
| Build time, riêng Vite | 11,38 s | 7,95 s | Ít hơn 3,43 s trong lần đo cuối |
| Docker image size | Not Measured | Not Measured | Not Measured |
| Backend test results | 72 qua | 78 qua | Thêm 6 |
| Frontend test results | 11 unit qua | 11 unit qua | Giữ nguyên |
| Playwright | Not Measured | 12 qua | Chưa có baseline trước refactor |

## Cách đọc và tái lập

- Đếm dòng vật lý trong frontend/src và backend/app với phần mở rộng ts, tsx, css, py. Backend từ 12 file và 2654 dòng thành 16 file và 2726 dòng. Đếm số lần lặp sau lần đầu của cửa sổ 8 dòng liên tiếp, bỏ khoảng trắng hai đầu, loại cửa sổ có dòng trống. Phương pháp này không phát hiện logic tương đương viết khác nhau.
- Chạy npm --prefix frontend run build. Cộng index.js và workspace.js cho lần vào workspace chưa mở biểu đồ. Tải thêm 491,55 kB khi cần Monitoring. Gzip là ước lượng Vite. Không phải số byte thực truyền qua nginx. Không thấy chuỗi Northstar, @xyflow hay react-flow__ trong ba JS production. Cảnh báo chunk trên 500 kB đã hết. Lần build khác cùng mã khi chạy đồng thời test mất 12,07 s. Chưa đủ mẫu để kết luận build nhanh hơn ổn định.
- Mock Python dưới đây chạy tại backend với môi trường dev. Đếm lời gọi phương thức, không đo HTTP thật hay phân trang trong catalog. Playwright workspace.spec.ts kiểm tra riêng hai request overview và overview/lines, cùng một lần đọc CPU dùng cho trend và detail. Chưa đo độ trễ Zammad, Zabbix, SQL hay bộ nhớ.
- ESLint, TypeScript và Ruff qua. Pytest còn cảnh báo deprecated BlockingPortal từ Starlette. Chromium chạy bằng hai server Vite trong cùng launcher trên 4593 và 4594 với API mô phỏng. Không gọi hệ thống thật.

```python
from unittest.mock import Mock,patch
from app import support as s
api=Mock()
api.catalog.return_value=[dict(id=i,name=n) for i,n in enumerate(['new','open','closed'],1)]
api.call.return_value={'total_count':8}
args=dict(user={'role':'service'},organization=None,tag='')
with patch.object(s,'configuration',return_value={'mappings':{}}),patch.object(s,'client',return_value=api):
 s.ticket_overview(group=None,**args)
 if hasattr(s,'line_overviews'):
  result=s.line_overviews(groups='1,2,3,4',**args)
  assert len(result)==4
 else:
  for i in range(1,5):s.ticket_overview(group=i,lines=True,**args)
 print(api.catalog.call_count,api.call.call_count)
```
