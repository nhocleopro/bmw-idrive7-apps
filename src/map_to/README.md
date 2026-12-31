# Big Map (`map_to`)

> Thử lần đầu khi xe đỗ. Bấm **Big map** trong app là mọi thứ về như cũ. Biển tốc độ, biển báo và dẫn đường cần thêm HUD Widgets và app iOS trên iPhone.

![Original blue](previews/stock.png)

*Ảnh dựng trên máy từ chính mã của app; bản đồ và số liệu là mẫu.*

**Cần có:** iDrive 7, cụm 12.3", và từ nguồn `robertnisipeanu/idrive-apps`: cluster-render ≥ 0.8.11, Maps on cluster ≥ 0.14.5 (map nét từ 0.10.0 và 0.18.0).

Map của điện thoại (Maps on cluster) phủ rộng trên cụm đồng hồ iDrive 7, nằm sau đồng hồ do app vẽ (30 mẫu, chọn ngay trên trang của app). Không dùng bản fork nào.

- `bigmap.js` xin cluster-render đặt map lên panel (host from layers) với cỡ riêng (`map_to/wide`, 1488x624), đăng ký qua `cluster_map_layouts.js`.
- `geometry.js`: chỗ của map và luật vẽ. Panel được trộn **thẳng lên hình BMW**, nên không lớp nào được "xóa" (trên X3 nó tô thành màu đen, che xăng, nước, giờ, nhiệt độ). Không vẽ gì từ y 646 xuống: che chữ P/R/N/D ở đó thì cụm tự vẽ một ô đen ở bên phải. Map dừng ở x 216 và 1704 để chừa kim xăng và nhiệt độ nước.
- Đổi mẫu (0.8.1): chỉ hai đồng hồ được làm mới, chồng lên cái cũ rồi mới bỏ cái cũ; nền, chữ và map đứng yên. Setting **Bottom edge of the map** → Lower: map xuống tới y 656 (G30), mặc định 646 (X3).
- `sharelog.js` (0.8.1): log của app chép thêm vào `/dev/shm/map_to/map_to.log` để Halo HUD đọc qua HUD Widgets (0.5.4).
- `readouts.js`, `cardata.js`: số tốc độ, phần bên phải và hai đồng hồ. Map chỉ lên khi đồng hồ và số của app đã thật sự hiện (`shown`); tốc độ hoặc vòng tua trễ quá 2 giây thì mọi thứ rút hết, cụm BMW và map thường trở lại. Không có dữ liệu demo.
- `pages.js` (0.3.0): 6 trang bên phải (My values, Trip, Now playing, Tyres, Power and torque, G-force), đổi bằng nút trong app hoặc nút BC trên cần xi nhan (bit 0x40, theo Cockpit+, chưa kiểm chứng trên X3).
- `design.js`: dải tốc độ và vòng tua do app vẽ. Ba kiểu theo đồng hồ gốc BMW (Original blue, Original red, M) và tám kiểu tròn (Arc, Blade, Segments, Needle, Minimal, Classic, Dots, Comet), cùng nền tối che đồng hồ BMW.
- Font (0.9.0): Settings → Font, hoặc nút Font trên trang app. Mặc định mỗi kiểu một font riêng; Montserrat và Sora thay số tốc độ, số trên thang và chữ nhỏ, Unbounded chỉ thay số; tên bài hát luôn là Barlow (đủ dấu tiếng Việt). Tạo bằng `tools/bake_font.sh`. cluster-render chỉ cho một app 8 font, nên lúc đổi chỉ giữ số tốc độ cũ.
- Bốn mẫu (0.13.0), vẽ mới, không lấy ảnh hay mã của tác giả: Gemelli (`design.js`, hai cung theo thang BMW, 9 đèn sang số thay logo M), Sport, Navi và một mẫu theo phong cách Volvo (`extras.js`). Trang lốp chỉ còn số của bốn bánh quanh hình xe, bánh dưới 1,8 bar thì đỏ.
- Ba mẫu mới (0.15.0, `extras.js`), vẽ mới cho app này: Crystal (vòng pha lê), Chicane (ngoặc xanh/đỏ, mảng màu sau số), Drive 8 (ngoặc bạch kim, dải sáng ấm). Chưa thử trên xe.
- `extras.js` (0.10.0): bốn mẫu mới Curve, Aviator, Neon, Chrono. `node tools/gallery.js <out.html>`: trang xem đủ các mẫu để chọn giữ hay bỏ.
- Lớp mờ dưới số tốc độ và phần bên phải (0.12.0): mặc định nhẹ để thấy map; Settings → Shade over the map → Strong khi map nền sáng.
- Logo M (0.8.2): map che logo M gốc ở giữa phía trên nên app vẽ lại đúng chỗ đó, chỉ với ba kiểu theo đồng hồ BMW (Original blue, Original red, M). Vị trí đo từ ảnh X3.
- `luxury.js` (0.7.0): tám kiểu theo phong cách hãng khác, vẽ mới cho cụm này: Audi, Audi RS, Porsche, Porsche Classic, Mercedes, Ferrari, Bentley, Lamborghini. Không dùng logo, ảnh hay font của các hãng; các hãng không liên quan tới app. Màu theo từng kiểu, không theo mục Colours.
- `limit.js` (0.7.0): biển giới hạn tốc độ lấy từ điện thoại (Halo HUD hoặc CarPilot) như trên HUD, vẽ đúng chỗ biển của BMW. Cần HUD Widgets từ 0.5.1 với Phone link bật: app đó nhận tin từ iPhone và ghi giới hạn vào `/dev/shm/hud-widgets/limit.json`. Quá 6 giây không có tin, hoặc đường không có dữ liệu, thì không có biển. Vượt quá 3 km/h thì biển nhấp nháy (không áp dụng cho giới hạn suy đoán).
- `roadsign.js` (0.11.0): biển cấm và biển hiệu lệnh sắp tới từ Halo HUD (≥ 0.3.0), ngay bên phải biển tốc độ, kèm khoảng cách. HUD Widgets (≥ 0.6.1) chuyển ảnh biển qua `/dev/shm/hud-widgets/sign.json`. Settings: Road signs beside the speed limit (On/Off), show from 150/300/500 m. Quá 6 giây không có tin thì biển mất.
- Hai lớp quanh map: nền tối bên dưới, lớp mờ bên trên cho dễ đọc. `previews.js` và `styles/`: ảnh xem trước của từng mẫu (`tools/previews.sh`).
- `bmwcurve.js` (0.5.0): đường viền và thang chia thật của BMW (0-20-40-60-100-140-200-260 km/h, 0-7), đọc từ ảnh chụp ba xe khác, chưa đo trên X3.
- **Tự khởi động cùng xe** (0.6.1, `runtime.js`): app chạy nền không cần mở, chờ 20 giây rồi đưa map lên nếu lần trước đang bật. Tắt ở Settings → Start with the car. `guard.js`: ba lần liên tiếp map lên mà cụm hay head unit gặp sự cố trong phút đầu thì app tự tắt map, và chỉ bật lại khi người lái bấm.
- `letters/`: chữ Barlow và Michroma (SIL OFL 1.1), mặt số và ảnh trường, tạo bằng `tools/bake.sh`. Ảnh mô phỏng từ chính các lớp của app: `tools/sim.sh <thư mục tạm>`.
- `watch.js`: tốc độ cruise đã đặt (hiện dưới số tốc độ); mặc định giữ map khi bật cruise thường, chỉ nhường khi có ACC / xe tự đánh lái (setting `cruise`); mở một ô (`cutout`) cho Check Control mới. Chỉ đọc tín hiệu.

Đường viền KOMBI4 lấy từ Cockpit+ (Hyperionism/idrive7-cockpit-plus, GPL-3.0) nên app này là GPL-3.0. 

Build: `./build.sh`. cần `oap-sdk` lấy từ xe ở `../idrive7-apps/oap-sdk`; gói do lệnh này tạo có oap-sdk nên không đăng công khai (bản phát hành đã bỏ nó ra).
Test: `node test/runtime_test.js`, `test/start_test.js` (khởi động cùng xe, Docker), `node test/watch_test.js`, `node test/values_test.js`, `node test/looks_test.js`; `test/service_test.js` chạy với `host_service` của cluster-render (Docker).
Ảnh mô phỏng: `previews/` (nền đồng hồ là hình vẽ tạm, không phải ảnh X3).
