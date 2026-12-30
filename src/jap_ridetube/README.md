# BimTube

Xem YouTube trên màn hình BMW iDrive 7 (MGU), chạy ngay trên xe bằng mạng của xe. Tên video đủ dấu tiếng Việt.
App không chính thức, không liên quan tới Google, YouTube hay BMW.

- **Cài:** MGU Store → nguồn `nhocleopro/bmw-idrive7-apps` → BimTube. Store cài kèm dịch vụ nền `jap-ridetube-d` và `jap-node22`.
- **Khi xe chạy:** chỉ còn tiếng. *Video while driving* mặc định tắt, chỉ dành cho người ngồi ghế phụ.
- **Dữ liệu:** không có mục gửi log về nhà phát triển. Log chỉ nằm trên xe.
- **Đăng nhập:** bằng mã trên điện thoại; app không thấy mật khẩu. Đã đăng nhập thì video đã xem vào lịch sử YouTube.

[Hướng dẫn](docs/GUIDE.md) · [Build và kiểm thử](docs/DEVELOPMENT.md) · [Thay đổi](CHANGELOG.md)

Id `jap_ridetube` và `jap-ridetube-d` phải giữ nguyên: dịch vụ nền dò đúng tên đó, và bản cập nhật cài đè giữ dữ liệu.

## Giấy phép

GPL-3.0-or-later ([LICENSE](LICENSE)). Thông báo bản quyền: [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES).
