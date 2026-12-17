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


## 2026-12-16 · Zammad manual mapping

Vào Settings → User → Zammad access để cấp và thu hồi quyền. Khi chỉ có một tài khoản Service ban đầu, CSC tự cấp quyền cho tài khoản đó. Nếu đã có nhiều tài khoản Service và chưa có quản trị viên, từng tài khoản phải chọn cùng một người rồi bấm Refresh. Tài khoản không còn sử dụng có thể làm bước khởi tạo bị kẹt. Sau đó chỉ quản trị viên được cấp hoặc thu hồi quyền, luôn giữ ít nhất một người. Quyền lưu trong PostgreSQL và có hiệu lực ở yêu cầu tiếp theo. Giữ nguyên khóa connections.key và volume PostgreSQL.

1. Mở #/settings/zammad, nhập URL và token, Test Connection, chọn Product lines và Save settings. Nếu Zammad đã gửi xác nhận, để trống Public acknowledgement để tránh phản hồi trùng.
2. Refresh Organizations chỉ đọc. Chọn CSC Customer theo dòng Organization rồi Save mapping hoặc Save all changes. Save settings riêng không lưu bản nháp mapping. Đổi endpoint cần xác nhận gỡ các liên kết cũ trước khi gán lại. Unmap rồi lưu có thể thu hồi quyền khi Zammad offline nếu đã có catalog lưu sẵn.
3. Kiểm tra Customers → Tickets → Support Integration, Manage Mapping và #/support bằng hai tài khoản Customer thử nghiệm. Kiểm tra cả truy cập trực tiếp ID và tệp nội bộ sau khi gỡ liên kết. Các bộ lọc ghi current page chỉ áp dụng trên trang hiện tại.
4. Agent tiếp theo tập trung thống kê toàn bộ hàng đợi, bộ lọc phía API, upload và kiểm thử persistence. Không sửa Trigger, Scheduler hoặc dữ liệu Zammad để chạy test.

## 2026-12-16 · Customers and Support

Customers → chọn khách hàng → User Login Management để tạo hoặc thay thế tài khoản. Lưu sẽ thay toàn bộ tài khoản cũ của khách bằng một tài khoản và thu hồi phiên đăng nhập. Edit customer giữ nguyên ID. Delete yêu cầu nhập ID và xóa dữ liệu liên kết cục bộ. Với khách đã mapping, cần quyền quản trị Zammad hoặc gỡ mapping trước. Support dùng bộ lọc Customer và trạng thái theo ID từ Zammad.

## 2026-12-16 · Ticket overview

Support → Ticket overview lấy tổng New và Processing (Open trong Zammad) theo Customer qua GET /api/v1/workspace/support/overview. Bấm thẻ để lọc hàng đợi. All loại Merged và Pending Close. Bộ lọc trong trang và Unmapped trên trang không thay đổi tổng. CSC không đổi trạng thái khi đọc ticket. Phase và Routing đã bỏ khỏi giao diện chi tiết. Dùng Open in Zammad để xử lý.

## 2026-12-16 · Product lines

Support mở Active (New + Open/Processing). Product lines đọc các Group đang hoạt động từ Zammad. Mỗi lần hiển thị tối đa 4 thẻ với 2 yêu cầu song song từ CSC UI. Bấm line để lọc trước phân trang, thêm một tag tùy chọn, chọn All lines để bỏ cả hai. Danh sách nhóm được phép tạo ticket vẫn theo Settings. Tổng phụ thuộc quyền token, không tính Pending. Bấm Refresh để cập nhật. Customer Portal không nhận các thẻ nội bộ.

Kiểm thử pilot đề xuất: email và portal cùng tạo ticket, chỉ gửi một xác nhận. Ticket chưa phân loại phải có người trực theo dõi. Đổi Group phải giữ nguyên mã ticket. Kiểm tra ticket có nhiều tag, không có tag, khách phản hồi sau khi đóng, đổi ca và lỗi kết nối. Đối chiếu số liệu với cùng tài khoản Zammad trước khi nhận bàn giao.

## Zammad sync (2026-12-16)

Keep REST configured. In Settings > Zammad choose Auto refresh (60 seconds by default). Generate a signature token over HTTPS and transfer it directly to Zammad's Signature Token field. Use the HTTPS CSC origin reachable from Zammad with /api/v1/webhooks/zammad. Forward POST bodies and X-Hub-Signature-256 unchanged. Enable the signed webhook in CSC and attach it to Zammad create and update triggers. Verify delivery with Check status and a test ticket in a sandbox. Rotate both ends together.

Customer submissions use web articles. Include web in customer follow-up rules and check all product groups. Zammad handles acknowledgment. Send email submits an outbound email through Zammad to the verified requester. Add internal note records a private note.

## Incidents and accounts

Open Monitoring for a customer and choose View incidents. Zabbix problems reads the latest 100 unresolved events in the configured host group on demand. Select Create incident or create a manual incident. CSC records changes independently of Zabbix and Zammad. Resolving an incident requires a note and leaves the source alert and ticket unchanged.

Link an existing ticket using the numeric ID from its CSC URL. Create linked ticket opens the support form with the customer and subject prefilled. Review the subject and supply a public description before sending. Internal history stays in CSC. Ticket creation and linking are separate requests. If linking fails after creation, link the existing ID manually to avoid duplicates.

Under Settings > User, current CSC support administrators can create a service login or the first login for a customer. A new service login has access to all customers without administrator rights. Use Customers to change an existing customer login. No credentials are emailed.

## Incident automation · 2026-12-16

Use Settings → Automation as an existing CSC support administrator. The default for every customer is off. The API starts the background worker and installs additive PostgreSQL tables and columns at startup. A database advisory lock serializes polling across API replicas. The interval is about 60 seconds after each customer run. Keep the backend running. No webhook, new token in .env or separate worker container is required.

### Prepare Zammad before enabling ticket writes

1. Under Manage → Groups create exactly **CSC Internal Monitoring**. Keep it out of customer product choices. Grant access to the CSC integration agent and the technical team only. Choose an internal sender. Do not route incoming customer mail to this group.
2. Under Manage → Users create a dedicated active requester with a CSC-controlled mailbox. Give it no primary or secondary organization. Do not reuse a customer or a customer-facing distribution list. Check domain-based automatic organization assignment. Never map this account to a customer.
3. Under Manage → Trigger add a group exclusion to every customer-facing notification and rerouting rule. Exclude CSC Internal Monitoring in every alternative branch. Review 00 Auto Acknowledgement, 10/20/30/40 routing, 91 Customer Follow-up, 92 reminders, 95 Ticket Closed, 99 Unclassified, and all custom rules. Limit acknowledgement to Customer sender and intended inbound channels. Exclude internal articles from customer email actions. Review scheduler actions, SLA escalations, webhooks, forwarding and deletion jobs too.
4. For internal notifications create a rule scoped to ticket creation, group CSC Internal Monitoring, sender Agent and type note. Deliver only to a verified CSC technical group. Avoid generic customer recipients. Never use the monitoring tag as the sole guard. CSC adds internal-monitoring after the ticket POST. The first trigger may fire before tagging. Allow the integration agent to read users and groups, create and update tickets and add tags.
5. Use a test customer and controlled mailboxes. Check actual recipients in Zammad ticket history and outgoing mail logs for create, reminders, recovery and close. Verify the public portal cannot access the ticket even by direct ID. Do not enable production ticket writes until these checks pass.

### Run and verify

- In Zabbix, allow the existing read-only account problem.get and event.get for the selected host group. Enable incident creation first. All currently active unsuppressed events at or above the configured threshold are eligible, including older events. Existing manually imported incidents are not taken over.
- Enable internal tickets separately. Use Average for incidents and High for tickets as a starting point. Enter the internal requester and confirm trigger checks. Check status after a minute. If the connection, group ID or requester changes, review and save again.
- Incident recovery needs a positive recovery event ID and no active problem for the same trigger. CSC waits 15 minutes by default. Internal ticket updates require ticket automation and the original destination. Closing is optional and off by default. Customer tickets are never updated by the worker.
- Notify customer opens a separate blank email form. Select the requester, review the customer, product, subject, body and attachments and confirm. The public ticket is linked separately. Do not copy private logs. If linking fails, use the existing ticket ID and do not resend.
- Verify creation in Zammad means a write outcome was uncertain. Search for the exact [CSC-INTERNAL] INC- prefix and incident number before taking action. CSC does not retry uncertain sends. Check monitoring tag or Check recovery note means the corresponding update needs manual review. To stop future runs disable automation and save. An in-progress run can finish.

## Quy tắc phát triển module beta

- Trước khi sửa, tìm tính năng tương tự, xác định module sở hữu và component, hook, API client có thể dùng lại. Ghi tác động đến DB, API, số request, quyền, tenant và test dự kiến.
- Khi file vượt khoảng 500 dòng, rà soát trách nhiệm. Trên 800 dòng, đánh giá tách theo nghiệp vụ. Đây là ngưỡng cảnh báo. Tránh tách cơ học, sao chép component để đổi props, lặp logic hoặc gom mọi thứ vào utils.
- Ưu tiên dependency sẵn có. Nêu lợi ích, chi phí bundle và phương án gỡ trước khi thêm thư viện. Tách tải phần nặng. Giới hạn song song và phân trang. Hủy GET lỗi thời, kiểm tra polling, không retry mù thao tác ghi. Xác thực quyền và phạm vi trước cache.
- Khi nhiều người hoặc agent cùng làm, chốt người phụ trách từng đường dẫn, hợp đồng API và thứ tự tích hợp trước khi sửa. Một người chịu trách nhiệm mỗi file dùng chung, lockfile và migration. Kiểm tra git status, giữ diff của người khác, báo xung đột và bàn giao kèm test.
- Sau khi sửa, chạy typecheck, lint, test liên quan, production build và hồi quy cả hai vai trò. Kiểm tra cả demo khi sửa code chung. Ghi số đo có căn cứ, cập nhật tài liệu và ghi rõ giới hạn kiểm thử.

Khi giao việc Support, chọn dashboard, composer, timeline, bell hoặc settings trong frontend/src/features/support. Chủ module giữ workspace-support.tsx và hợp đồng API. Khi sửa backend, chọn support_models, support_metrics hoặc support_mail theo trách nhiệm. Đọc docs/ARCHITECTURE.md và docs/PERFORMANCE.md trước khi đổi điểm tích hợp.

## Đính kèm khi trả lời trên CSC

- **Reply** của CSC tạo email gửi requester cùng các địa chỉ CC đã chọn. **Internal note** tạo ghi chú riêng không có To hoặc CC. Chọn đúng kênh rồi kéo thả hoặc bấm Attach File. Hai kênh giữ file nháp riêng trong bộ nhớ tab khi đang mở ticket.
- Customer gửi phản hồi web. Khi chọn CC, Zammad nhận thêm article email cho người được chọn, bao gồm các file của phản hồi đó. Nếu gửi bản sao lỗi, kiểm tra article đã tạo trước khi xử lý lại.
- Hỗ trợ PNG, JPG, JPEG, GIF, WebP, PDF, TXT, CSV, LOG, ZIP, DOCX, XLSX, PPTX. Văn bản dùng UTF-8. Tối đa 5 file và tổng 10 MiB đã giải mã. Kiểm tra định dạng cơ bản không thay thế quét mã độc.
- Trên staging, dùng hộp thư thử để kiểm tra email nhận đủ file và Internal note không kích hoạt trigger gửi khách. Xác minh file theo từng article trên Zammad, tải lại qua CSC và thử bằng khách khác. Backup của Zammad cần bao gồm kho file thực tế.
