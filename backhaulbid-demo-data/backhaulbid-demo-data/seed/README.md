# Dữ liệu demo BackHaulBid

Bộ seed này xóa sạch dữ liệu của 4 database Postgres (identity, fleet, wallet, contract) và 2 database Mongo (bidding, notification), rồi nạp lại một bộ dữ liệu nhất quán như dữ liệu vận hành thật. Bảng `flyway_schema_history` được giữ nguyên.

Mọi mốc thời gian được tính theo **thời điểm chạy seed**. Vì vậy sau mỗi lần chạy luôn có phòng đấu giá đang mở: 3 phòng ngắn hạn (đóng sau vài giờ đến 2 ngày) và 3 gói thầu dài hạn (đóng sau 75 ngày, 6 tháng và 12 tháng).

## Chạy lại

```bash
bash backhaulbid-demo-data/seed/seed.sh          # nạp vào Docker local
bash backhaulbid-demo-data/seed/seed.sh --k3s    # nạp vào K3s Cloud DBs (k3s/.env.k3s)
GATEWAY=https://backhaulbid.hoangdev.shop node backhaulbid-demo-data/seed/verify.mjs
```

Cần Docker stack (hoặc kết nối K3s Cloud với `--k3s`) và Node 20+. Python + Pillow chỉ cần khi phải render lại ảnh. Ảnh và chứng từ đã được upload lên S3 qua media-service. `media-manifest.json` lưu key của chúng nên lần chạy sau không upload lại.

## Tài khoản (mật khẩu chung: `12345678`, đăng nhập bằng số điện thoại)

| Vai trò | SĐT | Tên / đơn vị | Tình trạng |
|---|---|---|---|
| **Admin (chính)** | **0900000001** | Phạm Minh Quân | Đầy đủ quyền |
| Admin (phụ) | 0900000002 | Lê Thị Ngọc Mai | Người duyệt hồ sơ |
| **Chủ hàng (chính)** | **0900000003** | Nguyễn Thị Thu Hà – CTCP Thực phẩm Sài Gòn Xanh | Đã xác minh, có nhiều phiên, chuyến và ví |
| Chủ hàng | 0900000004 | Nội thất Gỗ Phương Nam | Đã xác minh |
| Chủ hàng | 0900000005 | CTCP Dược phẩm Minh Tâm | Đã xác minh, đại diện theo ủy quyền |
| Chủ hàng | 0900000006 | Điện máy Hoàng Long | Doanh nghiệp **chờ duyệt** |
| Chủ hàng | 0900000007 | HTX Nông sản Langbiang | Doanh nghiệp **bị từ chối** |
| Chủ hàng | 0900000008 | Lý Minh Khoa | eKYC **chờ duyệt** (có trong hàng đợi admin) |
| Chủ hàng | 0900000009 | Mai Anh Tuấn | Tài khoản **INACTIVE**, eKYC bị từ chối |
| **Nhà xe (chính)** | **0900000010** | Trần Văn Phúc – Công ty TNHH Vận tải Phúc An | Đã xác minh, 5 xe, 5 tài xế, điểm uy tín 95 |
| Nhà xe | 0900000011 | Vận tải Bắc Nam Express | Uy tín 90, có yêu cầu rút tiền đang chờ |
| Nhà xe | 0900000012 | CTCP Logistics Mekong Trans | Uy tín 100 |
| Nhà xe | 0900000013 | Container Hải Phòng Sea | Uy tín 65 (dưới ngưỡng 70, **không được đăng ký phiên mới**) |
| Nhà xe | 0900000014 | Vận tải Tây Nguyên | Doanh nghiệp, xe, tài xế **chờ duyệt** |
| Nhà xe | 0900000015 | Vận tải Hùng Cường | Tài khoản **BLOCKED**, uy tín 40 |
| Nhà xe | 0900000016 | Võ Thành Nhân | Vừa đăng ký: **chưa eKYC, chưa xác thực doanh nghiệp** |

## Những gì có thể thử ngay

- **Chủ hàng chính (`0900000003`)**: ký hợp đồng đang chờ chủ hàng ký (nhà xe đã ký), chọn người thắng cho phiên đấu giá kín vừa kết thúc, xác nhận đã nhận hàng cho chuyến đang ở trạng thái *Đã giao*, theo dõi GPS 2 chuyến đang chạy, xem hồ sơ bồi thường ở đủ 10 trạng thái.
- **Nhà xe chính (`0900000010`)**: ký hợp đồng vừa trúng (còn khoảng 21 giờ), đặt giá trong các phòng đang mở, đăng ký phiên đang mở đăng ký, cấp mã tài xế cho chuyến chờ lấy hàng.
- **Đấu giá nhiều bên**: Phúc An (0900000010), Bắc Nam (0900000011) và Mekong (0900000012) cùng có mặt trong các phòng đang mở. Riêng phòng container chỉ có Phúc An, Mekong và Hải Phòng Sea vì Bắc Nam không có đầu kéo. Có thể đăng nhập 2 trình duyệt để trả giá qua lại. Hải Phòng Sea (0900000013) cho thấy trường hợp bị chặn vì uy tín 65.
- **Admin**: duyệt eKYC chờ duyệt, duyệt doanh nghiệp/xe/tài xế chờ duyệt, xử lý khiếu nại, duyệt rút tiền, xem phạt trễ hạn.

## Tệp

| Tệp | Nội dung |
|---|---|
| `master.mjs` | Tài khoản, doanh nghiệp, địa điểm (tọa độ thật), xe, tài xế |
| `scenarios.mjs` | 38 phiên đấu giá và 26 chuyến xe, phủ mọi trạng thái |
| `generate.mjs` | Sinh SQL và script Mongo. Sổ cái ví chạy theo thời gian nên số dư luôn khớp giao dịch |
| `render_media.py`, `upload_media.mjs` | Tạo ảnh/chứng từ và upload qua media-service |
| `out/` | SQL và script Mongo đã sinh ra lần gần nhất |

`admin_settings` chỉ có 4 dòng vì mỗi scope (general, auction, payment, notification) là duy nhất. `carrier_reputations` có 6 dòng, mỗi nhà xe một dòng.
