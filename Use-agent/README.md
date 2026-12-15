# Kết nối Zammad tập trung với CSC Service Centre

**Dành cho quản trị viên CSC Service · Beta · 14/12/2026**

CSC dùng một Zammad chung. Sau khi cấu hình, khách đăng nhập bằng tài khoản CSC Customer và mở **Support** để xem các ticket của Organization đã gán. Nhân viên CSC xem hàng đợi liên tổ chức theo quyền của tài khoản tích hợp. Zammad lưu ticket, hội thoại, Group và Priority.

[Chuẩn bị Zammad](#zammad) · [Kết nối trên web](#settings) · [Thông báo và trả lời tự động](#notify) · [Kiểm tra](#verify) · [Xử lý lỗi](#errors) · [Hướng dẫn dùng agent](#agent)

<a id="zammad"></a>

## 1. Chuẩn bị trên Zammad

1. Đăng nhập bằng quản trị viên. Mở **Admin → System → API** và bật **Token Access**. Tên mục có thể khác theo phiên bản và ngôn ngữ.
2. Trong **Admin → Manage → Organizations**, kiểm tra từng khách có Organization riêng và đang hoạt động. Với hai tổ chức trùng tên, dùng ID để phân biệt. Kiểm tra cả các ticket lịch sử đã có đúng Organization.
3. Trong **Users**, kiểm tra người gửi có email trùng email đăng nhập Customer Portal, đang hoạt động và có **primary organization** đúng. CSC tra email khi tạo ticket. Tạo hồ sơ bên CSC chưa tự tạo người dùng Zammad.
4. Trong **Groups**, tạo hoặc dùng lại nhóm theo sản phẩm, ví dụ Proxmox, Cloudian, Supermicro. Gán đội kỹ thuật phù hợp vào từng nhóm. Kiểm tra địa chỉ gửi email của Group nếu dùng email.
5. Kiểm tra các Priority đang active. CSC đọc tên và ID từ Zammad. Nếu cần Critical, quản trị viên thêm mức này trong phần quản lý Ticket Priority của phiên bản đang dùng, sau đó thử lại kết nối. Không đổi ID của priority cũ để khớp ví dụ.
6. Tạo tài khoản tích hợp riêng với quyền **ticket.agent** và **admin.group** để đọc danh mục nhóm. Quyền admin.group cho phép quản trị nhóm, chỉ cấp cho tài khoản tích hợp được kiểm soát. Cấp quyền đọc, tạo, thay đổi và ghi chú trên các Group cần phục vụ. Muốn CSC nhận mọi luồng, kiểm tra tất cả Group, kể cả nhóm tiếp nhận email, web và các nhóm chưa phân loại.
7. Đăng nhập bằng tài khoản tích hợp, chọn **Profile → Token Access → Create**. Đặt tên CSC Service Centre, chọn quyền tương ứng, hạn dùng phù hợp rồi sao chép token ngay. Dán trực tiếp vào Settings. Không gửi token qua chat hoặc commit vào Git.

**Kết nối mạng**. Máy chạy FastAPI cần phân giải và kết nối được tới Zammad. Ưu tiên HTTPS với chứng chỉ được máy backend tin cậy. URL mẫu là https://support.example.com hoặc https://support.example.com/api/v1. Backend tự thêm /api/v1 và không theo redirect. Beta dùng IPv4, hỗ trợ cổng mặc định và 80, 443, 3000, 8080, 8443. HTTP chỉ dùng với IPv4 riêng khi đã xác nhận mạng tin cậy. HTTP truyền cả token và dữ liệu ticket dạng rõ.

<a id="settings"></a>

## 2. Kết nối trên web CSC

Dùng bản đăng nhập thật qua npm run dev hoặc Compose. Khi nâng cấp từ bản trước, khởi động lại FastAPI để tạo bảng support_configuration. Tài khoản PostgreSQL cần quyền tạo bảng lần đầu. Với Compose, build lại web và api theo [README gốc](../README.md#compose). Không cần khai báo URL hoặc token Zammad trong .env.

1. Đăng nhập [CSC Service](http://localhost:5173/#/login/service). Nếu chưa có khách, chọn **Customers → Add Customer**. Dùng **Create Customer Portal login** với email đã kiểm tra ở bước 1.3.
2. Vào [Settings](http://localhost:5173/#/settings). Nhập **Server URL** và **Access token**. Chỉ dán chuỗi token, bỏ tiền tố Authorization. Nếu dùng HTTP nội bộ, đọc và xác nhận cảnh báo.
3. Chọn **Test Connection**. Backend thử đọc ticket, danh sách Organizations, Groups và Priorities. Thao tác này chưa tạo ticket hoặc lưu thay đổi. Kết quả thành công chứng minh quyền đọc các danh mục, quyền ghi cần kiểm tra tại mục 4.
4. Trong **Organization mapping**, chọn đúng tổ chức cho từng khách. Để **Access disabled** để chặn khách chưa gán. Một Organization chỉ gán cho một khách. Xác minh ID trước khi lưu vì mọi tài khoản cùng khách sẽ thấy toàn bộ ticket và trao đổi công khai của tổ chức đó, kể cả ticket cũ do người khác tạo. Quyền này do CSC quản lý độc lập với chế độ chia sẻ trong giao diện Zammad.
5. Tại **Product lines**, chọn ít nhất một Group. Những nhóm đã chọn xuất hiện khi tạo hoặc chuyển tuyến ticket. Danh sách này áp dụng chung cho các khách. Hàng đợi CSC vẫn nhận cả ticket từ nhóm chưa chọn nếu token có quyền.
6. Cấu hình mục 3 rồi nhấn **Save settings**. Khi xuất hiện thông báo lưu thành công, mở [Support](http://localhost:5173/#/support). Trình duyệt khách hàng không cần nhập token hoặc chọn Organization khi tạo ticket.
7. Khi thêm khách mới, mở lại Settings, giữ URL và để trống Access token, nhấn **Test Connection**, gán Organization và lưu. Khi đổi server, nhập lại token và rà soát toàn bộ ánh xạ. Khi xoay token, kiểm tra token mới, lưu rồi mới thu hồi token cũ.

| Ví dụ khách CSC | Organization Zammad | Nhóm sản phẩm có thể chọn |
|---|---|---|
| demo-a | Demo A (#10) | Proxmox, Cloudian, Supermicro |
| demo-b | Demo B (#20) | Proxmox, Cloudian, Supermicro |

**Quyền quản trị Beta**. Mọi tài khoản role service có thể thay đổi Settings và xem hàng đợi chung. Chỉ cấp role này cho nhân sự được phép. Token được mã hóa trong PostgreSQL bằng khóa dùng chung với kết nối Monitoring. Sao lưu riêng khóa tại %USERPROFILE%\.csc-service-center\connections.key trên Windows hoặc /app/keys/connections.key trong volume connection-keys trên Compose. Khi chuyển máy chủ, cần khôi phục khóa trước khi sử dụng lại token.

<a id="notify"></a>

## 3. Thông báo và phản hồi tự động

### Chuông trong portal CSC

Trong **Settings → Test Connection → Notifications & automatic replies**, bật **Notify CSC staff in the portal** rồi **Save settings**. Mở portal CSC và giữ tab hiển thị. Lần đọc đầu là mốc ban đầu. Mỗi 60 giây, chuông so sánh ID và thời điểm cập nhật của tối đa 30 ticket ở trang đầu do Zammad trả về. Bấm chuông rồi chọn ticket để mở và bỏ khỏi danh sách thông báo của phiên. Dấu ! báo lỗi lấy dữ liệu.

Chuông hoạt động trong phiên web. Tải lại trang đặt lại mốc. Khi có nhiều hơn 30 thay đổi giữa hai lần kiểm tra, có thể bỏ sót thông báo. Dùng thông báo gốc của Zammad cho trực ca, email và xử lý khi đóng trình duyệt.

### Xác nhận tự động trên ticket

Nhập nội dung vào **Public acknowledgement** rồi lưu. Ví dụ:

> CSC đã nhận được yêu cầu của quý khách. Đội hỗ trợ sẽ kiểm tra và cập nhật kết quả trong ticket này.

CSC thêm một ghi chú công khai sau khi tạo ticket thành công từ một trong hai portal. Để trống rồi lưu để tắt. Nếu ticket đã tạo nhưng ghi chú lỗi, mở ticket kiểm tra trước khi trả lời bổ sung. Lời xác nhận công khai này không đảm bảo Zammad gửi email.

### Email và các kênh khác

1. Kiểm tra kênh gửi ở **Zammad Admin → Channels → Email**, địa chỉ gửi của từng Group và khả năng gửi thử tới hộp thư pilot.
2. Mở **Manage → Trigger**, kiểm tra các trigger tự động có sẵn. Khi cần xác nhận qua email, tạo trigger chạy khi ticket được tạo, lọc theo Group và loại bài viết của kênh cần xử lý, ví dụ Email cho thư đến. Chọn hành động gửi email cho Customer, nhập tiêu đề và nội dung rồi lưu.
3. Nếu đã dùng trigger cho cả ticket tạo từ CSC, để trống Public acknowledgement khi muốn tránh hai lời xác nhận. Dùng điều kiện tạo mới để tránh lặp khi ghi chú hoặc phản hồi.
4. Mỗi kỹ sư kiểm tra **Profile → Notifications**, chọn Group và sự kiện tạo hoặc cập nhật ticket cần nhận. Thử một thư đến và một ticket từ portal. Kiểm tra lịch sử ticket và hộp thư để xác nhận kết quả.

<a id="verify"></a>

## 4. Quy trình vận hành và kiểm tra

| Thao tác | Kết quả cần kiểm tra |
|---|---|
| Đăng nhập khách A → Support → New ticket → chọn Proxmox, mức Normal, nhập Subject và Description → Create ticket | Ticket xuất hiện đúng Organization A và Group Proxmox trên Zammad. Có lời xác nhận nếu bật. |
| CSC → Support → tìm mã ticket → chọn Cloudian và High → Update routing | Zammad cập nhật đúng nhóm và mức độ. Bộ lọc CSC tìm trên trang hiện tại, dùng Next để xem trang sau. |
| CSC gửi tin với Internal note được tích | Chỉ nhân viên thấy ghi chú. Kiểm tra bằng cửa sổ khách riêng. |
| CSC bỏ tích Internal note, gửi phản hồi → khách chọn Refresh và trả lời | Hai bên thấy hội thoại công khai. Tin nhắn lưu dưới dạng note trên Zammad, qua tài khoản tích hợp chung. |
| Đăng nhập khách B bằng cửa sổ riêng, thử mở đường dẫn ticket A | Danh sách chỉ có ticket tổ chức B. Truy cập trực tiếp ticket A bị từ chối. |
| CSC tạo hộ khách bằng New ticket | Chọn mã khách và nhập email người gửi đã thuộc tổ chức đó trên Zammad. |
| Gửi email thử đến kênh khác và mở portal CSC | Kiểm tra ticket trong hàng đợi, Group tiếp nhận, chuông và trigger email theo cấu hình. |

<a id="errors"></a>

## 5. Xử lý lỗi

| Hiện tượng | Cách kiểm tra |
|---|---|
| Test Connection lỗi quyền | Kiểm tra Token Access, hạn token, quyền ticket.agent, admin.group, quyền từng Group và reverse proxy có chuyển header Authorization. |
| Lỗi TLS hoặc API | Kiểm tra DNS từ backend, cổng, CA và URL gốc. Tránh URL trang đăng nhập, liên kết ticket hoặc đường dẫn redirect. |
| Khách chưa được liên kết | Vào Settings, Test Connection, chọn Organization đúng khách rồi Save settings. |
| Không tạo được ticket | Đối chiếu email, trạng thái active, Organization chính và quyền tạo ticket của token. |
| Thiếu ticket | Kiểm tra Organization ngay trên ticket, quyền Group và chỉ mục tìm kiếm Zammad. Đợi đồng bộ rồi Refresh. |
| Ghi dữ liệu bị timeout | Tra cứu trực tiếp trên Zammad bằng tên, email và thời gian trước khi gửi lại để tránh tạo trùng. |
| Mất khóa mã hóa | Khôi phục khóa cũ hoặc nhập lại token và lưu. Kiểm tra cả Monitoring nếu thay khóa. |

Tài liệu Zammad chính thức: [API và xác thực](https://docs.zammad.org/en/latest/api/intro.html), [Group](https://docs.zammad.org/en/latest/api/group.html), [Ticket](https://docs.zammad.org/en/latest/api/ticket/index.html), [Article](https://docs.zammad.org/en/latest/api/ticket/articles.html), [Priority](https://docs.zammad.org/en/latest/api/ticket/priorities.html), [Trigger](https://admin-docs.zammad.org/en/latest/manage/trigger.html).

<a id="agent"></a>

# Hướng dẫn dùng agent cho CSC Service Centre

Mở Codex tại thư mục `D:\Project\CSC-Service-Centre`. Khi muốn sửa một tính năng, gọi tên module theo sidebar và mô tả điều anh muốn thấy hoặc làm được. Có thể gửi ảnh rồi chỉ vị trí cần sửa. Agent sẽ đối chiếu [AGENTS.md](../AGENTS.md) với mã đang có để tìm đúng màn hình và luồng liên quan.

## 1. Viết yêu cầu sao cho agent hiểu đúng

- **Vị trí.** Tên module, màn hình hoặc tab. Nếu hai portal nhìn khác nhau, ghi rõ `CSC Engineer`, `Customer Portal` hoặc cả hai.
- **Mục tiêu.** Mô tả thao tác hoặc vấn đề đang gặp. Với lỗi, ghi các bước để gặp lại và kết quả thực tế. Nếu gửi ảnh, chỉ rõ vị trí trên ảnh.
- **Kết quả mong muốn.** Nói rõ sau khi bấm, lọc, đổi trạng thái hoặc tải lại trang thì người dùng thấy gì. Chi tiết chưa có yêu cầu có thể để agent chọn theo giao diện hiện tại.
- **Phạm vi.** Ghi rõ cần chỉnh UI, làm tương tác trên dữ liệu demo, thêm backend hay tích hợp dịch vụ thật. Với yêu cầu ảnh hưởng nhiều module, ghi thứ tự cần làm.
- **Cách nghiệm thu.** Cho một tình huống có thể thử lại. Với lỗi, có thể dùng chính các bước tái hiện. Nếu có dữ liệu cũ, nói rõ hành vi cần có sau khi cập nhật.

Yêu cầu nhỏ có thể viết gọn như sau:

> **Overview, portal CSC Engineer.** Ở biểu đồ Health trend, làm cho chú giải dễ đọc hơn trên màn hình nhỏ. Dùng màu trạng thái hiện có. Kiểm tra bản sáng và tối, rồi gửi đường dẫn để tôi xem local.

Với yêu cầu dài, có thể sao chép mẫu này và điền các dòng phù hợp:

```text
Module / màn hình / portal:
Hiện tại hoặc các bước gặp lỗi:
Tôi muốn người dùng làm được:
Phạm vi lần này: UI / dữ liệu demo / backend / tích hợp
Khi nào tôi coi là đạt:
Ảnh hoặc log đã ẩn thông tin nhạy cảm, nếu có:
Thực hiện trực tiếp trong dự án và báo cách để tôi kiểm tra local.
```

## 2. Tên module trong Beta

| Nhóm sidebar | Gọi module | Đường dẫn local | Dùng khi yêu cầu về |
|---|---|---|---|
| Workspace | **Overview** | `#/overview` | KPI, sức khỏe hệ thống, biểu đồ xu hướng, lọc theo khách hàng |
| Workspace | **Customers** | `#/customers` | Danh sách khách hàng, Customer Detail, site và các tab chi tiết |
| Operations | **Monitoring** | `#/monitoring` | Trạng thái tài nguyên, cảnh báo, mức độ nghiêm trọng, thời điểm lấy mẫu |
| Operations | **Support** | `#/support` | Hàng đợi ticket, chi tiết ticket, phản hồi, ghi chú nội bộ |
| Operations | **Incidents** | `#/incidents` | Danh sách sự cố, timeline, cảnh báo nguồn và ticket liên quan |
| Infrastructure | **Assets** | `#/assets` | Danh mục tài sản, host, trạng thái và vị trí |
| Infrastructure | **Topology** | `#/topology` | Sơ đồ site, cụm, node và storage |
| Intelligence | **AI Assistant** | `#/ai` | Trang trợ lý, nút trợ lý nổi, hội thoại và nguồn tham chiếu |
| Intelligence | **Knowledge** | `#/knowledge` | Tìm kiếm SOP, FAQ và bài hướng dẫn |
| Business | **Contract & SLA** | `#/contracts` | Gói dịch vụ, giờ hỗ trợ và mục tiêu SLA |
| Business | **Reports** | `#/reports` | Báo cáo sức khỏe, ticket, kỳ báo cáo và bộ lọc |
| Administration | **Settings** | `#/settings` | Tuỳ chọn giao diện, trạng thái tích hợp và kiểm tra API |

Dùng các tên **Sidebar**, **Top bar**, **Global Search**, **Notifications** hoặc **Theme** cho yêu cầu thuộc phần dùng chung. Mở route bằng cách nối vào URL frontend local đang chạy, ví dụ `http://localhost:5173/#/support`. Customer Portal ở Beta hiện mở **Overview, Monitoring, Support, Assets, AI Assistant, Knowledge và Reports**.

## 3. Ví dụ có thể dùng ngay

### Sửa màn hình và tương tác demo

> **Support → Ticket queue, cả hai portal.** Thêm bộ lọc Priority cạnh Status. Khi chọn P1 rồi đổi Status, danh sách phải áp dụng đồng thời hai bộ lọc. Có trạng thái rỗng khi không có kết quả và nút xoá bộ lọc. Kiểm tra Customer Portal chỉ lọc trên ticket của khách hàng đó.

### Báo lỗi có cách kiểm tra lại

> **Support → Ticket detail, portal CSC Engineer.** Tôi mở một ticket, chọn Pending rồi tải lại trang. Nếu trạng thái quay về Open thì hãy tái hiện và sửa. Sau khi sửa, Pending phải được giữ qua reload với cả ticket mẫu và ticket mới tạo.

### Yêu cầu đi qua nhiều module

> **Monitoring → Incidents → Support.** Làm rõ liên kết trong luồng demo Apex Manufacturing. Từ cảnh báo node Proxmox, tôi cần mở đúng incident, rồi từ incident mở đúng ticket hiện có. Làm lần lượt theo ba màn hình. Cho tôi các bước bấm để kiểm tra và thử cả trường hợp incident chưa có ticket.

### Lên thiết kế trước khi làm tích hợp

> **Monitoring, tích hợp Zabbix.** Lên phương án trước, chưa sửa mã. Đề xuất một bước thử nghiệm với Zabbix test được phép sử dụng, một site Proxmox, quyền chỉ đọc và cách ánh xạ host theo khách hàng. Nêu cách kiểm tra khi mất kết nối hoặc dữ liệu cũ, cùng điều kiện để chuyển từ demo sang dữ liệu thật.

Khi đã chốt phương án, có thể giao tiếp thẳng vào bước cần làm, chẳng hạn **“Triển khai bước đọc dữ liệu từ Zabbix test theo phương án đã chốt. Kiểm tra kết nối, ánh xạ và trạng thái dữ liệu cũ.”** Cấu hình endpoint và thông tin xác thực ở môi trường local được phép sử dụng. Gửi log đã che token, mật khẩu và thông tin khách hàng nếu cần phân tích trong chat.

## 4. Góp ý sau khi xem local

1. Mở route hoặc làm theo các bước agent đã trả. So kết quả với hành vi anh yêu cầu, nhất là các thao tác lưu dữ liệu và các màn hình dùng chung giữa hai portal.
2. Gửi góp ý bám theo màn hình đã xem. Ví dụ **“Support → Ticket queue. Bộ lọc dùng đúng rồi. Trên màn hình 390 px, chuyển Priority xuống hàng dưới và giữ nút Clear filters cạnh ô Search.”**
3. Với mỗi phần đã sửa, dùng kết quả bàn giao để biết thay đổi nằm ở đâu, kiểm tra local thế nào, test nào đã chạy và còn gì chưa xác nhận. Nếu anh đã tự build hoặc test, ghi rõ lệnh và kết quả để agent tiếp tục từ đó.

Khi xây tính năng mới, ưu tiên một luồng có thể bấm thử từ đầu đến cuối. Với tính năng dùng dữ liệu thật, yêu cầu agent xác định nguồn dữ liệu, quyền truy cập theo khách hàng và hành vi khi dịch vụ lỗi trước khi nối vào luồng. Xem [roadmap](../docs/ROADMAP.md) để đặt việc vào đúng phase và [README dự án](../README.md) để chạy local.

Khi giao việc cho Monitoring, Support, Login, Customers hoặc Topology, dùng [luồng sản phẩm và tiêu chí pilot](../docs/PRODUCT_FLOWS.md) làm chuẩn.

## Settings trong CSC Service

**Tùy chọn cá nhân** tự lưu theo tài khoản trong trình duyệt hiện tại. Chọn English hoặc Tiếng Việt cho điều hướng và cài đặt, giao diện sáng, tối hoặc theo hệ thống, mật độ hiển thị và trang sau đăng nhập. Liên kết trực tiếp vẫn mở đúng trang được chỉ định. Monitoring dùng khoảng lịch sử 1, 6 hoặc 24 giờ và chu kỳ làm mới 30 giây, 1 hoặc 5 phút. Khôi phục mặc định chỉ tác động đến tùy chọn cá nhân.

**Cấu hình Zammad dùng chung** lưu trong PostgreSQL. Sau khi cập nhật backend, khởi động lại API để bổ sung cột catalog. Với kết nối cũ, mở Settings, kiểm tra các lựa chọn rồi bấm **Save settings** một lần để lưu danh mục. Nếu Zammad tạm ngừng hoạt động, cấu hình cũ chưa lưu danh mục sẽ hiện ID thay cho tên.

**Test Connection** đọc danh mục mới nhất. Chọn tối thiểu một nhóm sản phẩm và bấm **Save settings** để ghi cấu hình. Sau khi tải lại, ô token để trống có chủ đích. Backend dùng lại token đã mã hóa nếu URL không đổi. Khi chuyển máy chủ, nhập token mới và kiểm tra lại liên kết tổ chức trước khi lưu. Danh mục hiển thị là bản đã lưu, không phản ánh trạng thái kết nối trực tiếp.

## Monitoring và giao diện

Vào **Settings → Zabbix**, chọn khách hàng, nhập URL và token, chọn **Load Host Groups → Host group → Test Connection → Save Connection**. Bấm **Open monitoring** để xem dashboard. Cấu hình đã lưu vẫn được dùng sau khi chuyển tab.

Chọn khách hàng rồi chọn **Cluster / Host**. Mỗi host có item đang bật với tiền tố `proxmox_ve.cluster.` được tính là một cụm. Để số cụm chính xác, dùng một host đại diện cho mỗi cụm trong nhóm. Vòng máy ảo biểu diễn tỷ lệ VM chạy trên tổng VM chạy và dừng. Dấu gạch ngang báo thiếu mẫu. Bấm số liệu để xem lịch sử theo khoảng 1, 6 hoặc 24 giờ.

Trong **Settings → UI & Theme**, chọn sáng, tối hoặc theo hệ thống, bảng màu, mật độ và kiểu góc khung. **User** điều chỉnh trang mở đầu và cách hiện tài khoản. **System** điều chỉnh ngôn ngữ và mặc định Monitoring cho tài khoản trên trình duyệt này.

## Tài khoản, VM và xử lý ticket

- **Customers → chọn khách hàng → Tenant Management** hiển thị email đăng nhập Customer Portal. CSC Service chọn đúng email, bấm **Reset password**, nhập và xác nhận mật khẩu mới từ 8 đến 128 ký tự. Lưu thành công sẽ thu hồi các phiên cũ của tài khoản đó. Mật khẩu hiện tại không thể xem lại. Đây là tài khoản CSC, độc lập với Zammad và Zabbix.
- **Monitoring → Resource trends** tự hiển thị tối đa bốn biểu đồ có mẫu theo thứ tự CPU, RAM, storage, VM chạy và các chỉ số thay thế. Các nút chỉ số mở nhanh Metric history. Với nhiều interface, nút nhanh dùng interface đầu tiên có mẫu theo thứ tự danh mục. Xem tên interface trên biểu đồ và chọn interface khác ở Metric history.
- **Virtual machines** đọc tối đa 500 item trạng thái QEMU của host đang chọn theo mẫu proxmox_ve.node.qemu.status. Kiểm tra discovery nếu chỉ thấy tổng VM. Trạng thái là mẫu mới nhất, xem cột thời gian trước khi kết luận.
- **Support** mở tab Open. Kiểm tra thêm New để tiếp nhận yêu cầu mới. Pending, Closed và All dùng cho các hàng đợi khác. CSC Service lọc Organization trước khi phân trang. Ô tìm kiếm văn bản chỉ lọc trang hiện tại.
- **Phase** là tiến độ dùng chung hiển thị trong CSC. Khi chưa có lựa chọn thủ công, hệ thống suy ra từ trạng thái đóng và các phản hồi công khai đã tải. Phản hồi khớp mẫu xác nhận hiện tại được xem là tự động. Sau khi CSC Service bấm Save phase, lựa chọn này được giữ đến khi cập nhật tiếp theo. Thao tác này không gửi email, chuyển người phụ trách hoặc đóng ticket trên Zammad. Khởi động lại backend để tạo bảng ticket_progress trên PostgreSQL.
