# HUD Widgets

Hiện thông tin ngắn trên kính lái (HUD) của BMW iDrive 7. Không có gì đứng thường trực; mỗi thứ chỉ hiện khi có việc.

- **Không cần gì thêm:** tên bài hát vừa chuyển, đủ dấu tiếng Việt.
- **Cần cài thêm app iOS trên iPhone:** biển giới hạn tốc độ, biển cấm và biển hiệu lệnh phía trước, thẻ dẫn đường.

App chỉ đọc tín hiệu xe, không gửi lệnh chẩn đoán và không ghi vào hộp điều khiển nào. Cần cluster-render.

## Phone link

App iOS gửi dữ liệu qua Wi-Fi CarPlay tới cổng TCP 9871 của head unit (Settings → Phone link). Mỗi bản tin là một dòng
JSON, hoặc một lệnh HTTP. Quá 5 giây không có bản tin thì biển ẩn. Các trường: xem đầu file `apps/hud_widgets/phone.js`.
Thử không cần iPhone: `tools/phone_sim.py`.

## Build và kiểm tra

Cần kit [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) (có `oap-sdk` lấy từ xe) cạnh thư mục này
hoặc đặt `IDRIVE7_APPS`.

```bash
./build.sh
```
```bash
node tools/selftest.js
```
