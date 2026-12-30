# Trợ lý BMW

Trợ lý giọng nói tiếng Việt cho BMW iDrive 7 (MGU).

- Mic chỉ mở lúc bấm nút Mic trên vô-lăng, tự dừng khi nói xong rồi đóng lại. "Hey BMW" mặc định **tắt**.
- Lệnh làm xong thì chỉ hiện chữ trên màn hình; loa chỉ đọc câu trả lời (ví dụ áp suất lốp) và báo lỗi.
- Khi ra lệnh chỉ hiện một thanh nhỏ ở cạnh dưới, app chạy nền. Trang QR có lựa chọn toàn màn hình.
- Không phải xe nào cũng nhận đủ các lệnh dưới đây; tuỳ trang bị của xe.

## Gói giọng nói online

Tiếng nói được gửi lên **Gemini Live** (`gemini-transcribe-live-1`) ngay trong lúc nói; lệnh được hiểu từ chữ, ngay trên xe.
Khi Live lỗi, chậm hơn 1,5 giây, hoặc nghe ra câu không phải lệnh quen, cả đoạn ghi âm được gửi tới
**Gemini 3.5 Flash-Lite** (`gemini-3.5-flash-lite`). Cả hai dùng chung một key.
Live có [bậc miễn phí](https://ai.google.dev/gemini-api/docs/pricing#gemini-transcribe-live-1); bậc trả phí khoảng 0,0064 USD mỗi phút nói (12/2026).
Tạo key ở Google AI Studio, trong project **đã bật thanh toán**. Với key miễn phí, Google được dùng nội dung để cải
thiện sản phẩm và có thể cho người xem lại ([điều khoản](https://ai.google.dev/gemini-api/terms)).
Không lưu key vào repo; dán key qua trang QR, key nằm trên xe ở `/var/opt/bmw-voice/settings.json`.

## 11 Nhóm Lệnh Điều Khiển Xe Chuẩn BMW IPA

1. **Điều hoà 2 vùng & Kính (`Climate2` / `Climate`)**:
   - *"chỉnh điều hoà 22 độ"*, *"Ghế phụ 24 độ"*, *"Điều hoà tự động"*, *"Tôi nóng quá"*, *"Tăng gió"*, *"Mức gió 3"*, *"Bật MAX AC"*, *"Sấy kính trước"*, *"Sấy kính sau"*, *"Lấy gió trong"*.
2. **Ghế ngồi & Vô-lăng (`Climate2` / `ComfortFunction2` / `SteeringWheelClimate`)**:
   - *"Bật làm mát ghế tài mức 2"*, *"Tăng làm mát ghế"*, *"Sưởi ghế mức 2"*, *"Tắt quạt ghế"*, *"Bật massage ghế"*, *"Sưởi vô-lăng"*.
3. **Đèn viền nội thất chuẩn menu BMW (`ComfortFunctionIuK`)**:
   - *"đèn màu cam"*, *"Đèn nội thất màu đồng / đồng trắng / trắng / xanh dương / xanh băng / xanh lá / tím"*, *"Tăng độ sáng đèn"*, *"Độ sáng đèn 80%"*, *"Tắt đèn viền"*.
4. **Âm lượng & Điều khiển nhạc (`CommandControl` / `MediaPlayer`)**:
   - *"Âm lượng 35%"*, *"Tăng âm lượng"*, *"Giảm âm lượng"*, *"Tắt tiếng"*, *"Tăng âm lượng rồi qua bài tiếp theo"*, *"Đổi bài"*, *"Lùi bài"*, *"Tạm dừng nhạc"*, *"Phát tiếp nhạc"*.
5. **Cửa kính, Cửa sổ trời & Rèm (`WindowLifter` / `SunProtectionRoofWindows` / `SunBlinds`)**:
   - *"Hạ kính ghế tài"*, *"Hạ 2 kính trước 50%"*, *"Đóng hết kính"*, *"Hé kính thông gió"*, *"Mở cửa sổ trời"*, *"Đóng rèm trần"*, *"Mở rèm che nắng sau"*.
6. **Kiểm tra tình trạng xe (`CDS` / `VehicleInformation` / `TPMS`)**:
   - *"kiểm tra tình trạng xe"*, *"Áp suất lốp bao nhiêu"*, *"Nhiệt độ dầu máy"*, *"Còn bao nhiêu xăng"*, *"Bình ắc quy"*.
7. **Chế độ lái & Van bô (`FES` / `DrivingExcitement`)**:
   - *"Chế độ Sport"*, *"Chế độ Comfort"*, *"Chế độ Eco"*, *"Mở van bô"*, *"Đóng van bô"*.
8. **Camera 360 (`UserInteractionParkmenu`)**:
   - *"Bật camera 360"*, *"Camera trước"*, *"Tắt camera"*.
9. **Đèn trần / Đọc sách (`FlexLight`)**:
   - *"Bật đèn đọc sách"*, *"Tắt đèn trần"*.
10. **Cửa, Cốp & Gương (`CenterLockingService` / `Vehicle2` / `ExteriorMirrorDynamicControl`)**:
   - *"Khóa cửa"*, *"Mở chốt cửa"*, *"Mở cốp"*, *"Gập gương"* (tự động khóa an toàn theo tốc độ/số P và báo rõ nút vật lý nếu xe không mở qua bus).
11. **Kịch bản nhanh (`run_scene`)**:
   - *"Chế độ thư giãn"*, *"Làm mát nhanh"*, *"Chế độ lái đêm"*, *"Chế độ ấm áp"*.

## Tìm video trên BimTube bằng giọng nói (1.6.0)

Bấm Mic rồi nói *"Tìm nhạc remix trên YouTube"* (BimTube hiện kết quả) hoặc *"Phát nhạc Đen Vâu trên YouTube"* (phát video
đầu tiên). Cũng hiểu *"mở YouTube tìm …"*, *"tìm video …"*, *"xem video …"*. Cần BimTube 0.7.408 đang chạy; nếu app đang
đóng, trợ lý nhắc mở BimTube và lệnh còn hiệu lực hai phút. Lệnh đi qua file `/run/bmw-voice/youtube.json` (chỉ dịch vụ
này ghi), BimTube trả lời ở `/dev/shm/jap_ridetube/voice.json`. Log chỉ ghi lệnh có được nhận hay không, không ghi từ khoá.

## Cài đặt

1. MGU Store → Settings → Sources: thêm GitHub repo `nhocleopro/bmw-idrive7-apps`, kênh **Releases**.
2. Cài **Trợ lý BMW**; Store tự cài dịch vụ nền `bmw-voice`.
3. Mở app trên xe, quét QR, dán Gemini API key.
4. Bấm nút Mic trên vô-lăng rồi nói lệnh.

## Kiểm tra

```bash
node tests/bmw_voice_test.js && node scripts/check_node8.js
```

## Giấy phép

`tools/bmw-voice`: GPL-3.0-or-later. Phần còn lại: MIT, xem `LICENSE` và `kit/LICENSE`.
