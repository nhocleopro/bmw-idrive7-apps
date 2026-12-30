# BMW apps cho iDrive 7

Bốn app tiếng Việt cho màn hình BMW iDrive 7 (MGU), cài qua [MGU Store](https://github.com/robertnisipeanu/mgu-store).

**Đã test trên X3 G01 LCI.**

## Cài trên xe

Xe cần có MGU Store và internet (ví dụ hotspot điện thoại).

1. Store → Settings → Sources → thêm GitHub repo `nhocleopro/bmw-idrive7-apps`, kênh **Releases**.
2. Các app hiện trong danh sách; bấm cài. Dịch vụ nền đi kèm được Store tự cài.
3. Mở app một lần từ ô của nó sau mỗi lần cài hoặc cập nhật.

| App | Làm gì | Cần thêm |
|---|---|---|
| **HUD Widgets** | Hiện tên bài hát vừa chuyển trên kính lái (HUD) | cluster-render. Muốn hiện biển tốc độ, biển báo, dẫn đường: **cài thêm app iOS** |
| **Big Map** (bản thử nghiệm) | Map CarPlay / Android Auto phủ cụm đồng hồ 12.3", 27 mẫu đồng hồ | cluster-render và Maps on cluster. Muốn hiện biển tốc độ, biển báo, dẫn đường: HUD Widgets và **app iOS** |
| **BimTube** | Xem YouTube trên màn iDrive, tên video đủ dấu tiếng Việt | `mgu-inputgate` |
| **Trợ lý BMW** | Bấm nút Mic trên vô-lăng rồi ra lệnh bằng tiếng Việt | Gemini API key của bạn |

cluster-render và Maps on cluster nằm ở nguồn `robertnisipeanu/idrive-apps`, `mgu-inputgate` ở nguồn
`cauliflowermossgrape/idrive7-apps`. Cả hai có sẵn trong Store.

## Hình ảnh

**Big Map** trên xe thật, với bản đồ của điện thoại, áp suất lốp và biển tốc độ (biển tốc độ cần app iOS):

![Big Map trên cụm đồng hồ của xe](images/big-map-xe.jpg)

Thẻ dẫn đường bên phải khi đang chỉ đường: hướng rẽ, khoảng cách, thời gian và quãng đường còn lại (cần HUD Widgets và app iOS; tên đường trong ảnh được làm mờ):

![Thẻ dẫn đường của Big Map](images/big-map-dan-duong-xe.jpg)

Mẫu hai đồng hồ tròn (bản đồ trong ảnh được làm mờ để che vị trí):

![Big Map, mẫu đồng hồ tròn](images/big-map-xe-dong-ho.jpg)

**HUD Widgets** trên kính lái, có biển tốc độ và chỉ dẫn rẽ (cần app iOS):

![Biển tốc độ và chỉ dẫn trên HUD](images/hud-xe.jpg)

**BimTube** trên màn iDrive, tên video đủ dấu tiếng Việt:

![BimTube trên màn hình xe](images/bimtube-xe.jpg)

**Trợ lý BMW** sau một lệnh (ảnh từ màn giả lập, số liệu mẫu). Khi ra lệnh bằng nút Mic, trên xe chỉ hiện một thanh nhỏ ở cạnh dưới:

![Trang của Trợ lý BMW](images/tro-ly-bmw.png)

Một số mẫu khác của Big Map (ảnh dựng trên máy, bản đồ và số liệu là mẫu):

| Original blue | Audi |
|---|---|
| ![Original blue](src/map_to/previews/road_sign.png) | ![Audi](src/map_to/previews/audi.png) |
| **Neon** | **Sport** |
| ![Neon](src/map_to/previews/neon.png) | ![Sport](src/map_to/previews/sport.png) |

Xem đủ các mẫu ở [src/map_to/previews](src/map_to/previews). Tên mẫu chỉ mô tả phong cách; các hãng không liên quan tới app.

## App iOS

Head unit không tự biết giới hạn tốc độ, biển báo hay chỉ dẫn của app bản đồ trên điện thoại. Những thông tin này do một
app trên iPhone gửi sang xe qua Wi-Fi CarPlay. Không cài app iOS thì HUD Widgets chỉ hiện tên bài hát, Big Map chỉ hiện
map và đồng hồ. App iOS không nằm trong repo này.

## Lưu ý

- Bạn tự chịu rủi ro khi cài. Thử lần đầu khi xe đỗ. Các đời xe khác X3 G01 LCI chưa được kiểm chứng.
- `bmw-voice` và `jap-ridetube-d` là dịch vụ chạy quyền root.
- Trợ lý BMW gửi tiếng nói của bạn tới Google Gemini khi bạn bấm nút Mic.
- App không chính thức, không liên quan tới BMW, Google, YouTube hay Apple.

## Liên hệ

Góp ý, báo lỗi: Telegram [@nhocleopro](https://t.me/nhocleopro).
Khi báo lỗi, ghi rõ đời xe, phiên bản app và gửi kèm ảnh màn hình. Đừng gửi số VIN hay API key.

## Mã nguồn và giấy phép

Mã nguồn ở `src/`. Build cần `oap-sdk` của BMW lấy từ chính xe của bạn; repo và các gói cài không chứa nó.
Giấy phép từng app và thông báo bản quyền: [licenses/NOTICE.md](licenses/NOTICE.md).
