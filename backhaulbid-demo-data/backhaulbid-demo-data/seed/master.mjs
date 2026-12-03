// Master data: accounts, companies, places, vehicles and drivers. Everything else is derived from these.
import { uid } from './lib.mjs';

export const PASSWORD = '12345678';

// role, status, ekyc, company verification; `main` marks the three accounts the team logs in with.
export const ACCOUNTS = {
  A1: { main: true, role: 'ADMIN', phone: '0900000001', email: 'quan.pham@backhaulbid.vn', name: 'Phạm Minh Quân',
    address: '12 Nguyễn Văn Bảo, P. 4, Q. Gò Vấp, TP. Hồ Chí Minh', status: 'ACTIVE', createdDays: -120 },
  A2: { role: 'ADMIN', phone: '0900000002', email: 'mai.le@backhaulbid.vn', name: 'Lê Thị Ngọc Mai',
    address: '45 Hoàng Hoa Thám, P. 13, Q. Tân Bình, TP. Hồ Chí Minh', status: 'ACTIVE', createdDays: -118 },

  S1: { main: true, role: 'SHIPPER', phone: '0900000003', email: 'thuha.nguyen@saigonxanhfood.vn', name: 'Nguyễn Thị Thu Hà',
    address: 'Lô C5, Đường CN13, KCN Tân Bình, P. Tây Thạnh, Q. Tân Phú, TP. Hồ Chí Minh', status: 'ACTIVE', createdDays: -110,
    ekyc: 'VERIFIED', ekycMethod: 'NFC_AUTO',
    company: { name: 'Công ty Cổ phần Thực phẩm Sài Gòn Xanh', tax: '0315487296', verification: 'VERIFIED', status: 'ACTIVE',
      address: 'Lô C5, Đường CN13, KCN Tân Bình, P. Tây Thạnh, Q. Tân Phú, TP. Hồ Chí Minh' } },
  S2: { role: 'SHIPPER', phone: '0900000004', email: 'tung.vo@noithatphuongnam.vn', name: 'Võ Thanh Tùng',
    address: 'Số 8 Đại lộ Độc Lập, KCN VSIP I, TP. Thuận An, Bình Dương', status: 'ACTIVE', createdDays: -95,
    ekyc: 'VERIFIED', ekycMethod: 'NFC_AUTO',
    company: { name: 'Công ty TNHH Nội thất Gỗ Phương Nam', tax: '3702581946', verification: 'VERIFIED', status: 'ACTIVE',
      address: 'Số 8 Đại lộ Độc Lập, KCN VSIP I, TP. Thuận An, Bình Dương' } },
  S3: { role: 'SHIPPER', phone: '0900000005', email: 'trang.dang@duocminhtam.vn', name: 'Đặng Thu Trang',
    address: 'Lô 12, KCN Quang Minh, TT. Quang Minh, H. Mê Linh, Hà Nội', status: 'ACTIVE', createdDays: -90,
    ekyc: 'VERIFIED', ekycMethod: 'MANUAL_DOCUMENT_REVIEW',
    company: { name: 'Công ty Cổ phần Dược phẩm Minh Tâm', tax: '0108934527', verification: 'VERIFIED', status: 'ACTIVE',
      address: 'Lô 12, KCN Quang Minh, TT. Quang Minh, H. Mê Linh, Hà Nội', legalRep: 'Đặng Văn Minh', authorization: true } },
  S4: { role: 'SHIPPER', phone: '0900000006', email: 'bao.huynh@dienmayhoanglong.vn', name: 'Huỳnh Gia Bảo',
    address: '215 Nguyễn Hữu Thọ, P. Hòa Thuận Tây, Q. Hải Châu, Đà Nẵng', status: 'ACTIVE', createdDays: -6,
    ekyc: 'VERIFIED', ekycMethod: 'NFC_AUTO',
    company: { name: 'Công ty TNHH Điện máy Hoàng Long', tax: '0402175839', verification: 'PENDING', status: 'ACTIVE',
      address: 'Lô A7, KCN Hòa Khánh, Q. Liên Chiểu, Đà Nẵng' } },
  S5: { role: 'SHIPPER', phone: '0900000007', email: 'loc.bui@nongsanlangbiang.vn', name: 'Bùi Văn Lộc',
    address: 'Thôn Đa Thọ, X. Xuân Thọ, TP. Đà Lạt, Lâm Đồng', status: 'ACTIVE', createdDays: -21,
    ekyc: 'VERIFIED', ekycMethod: 'NFC_AUTO',
    company: { name: 'Hợp tác xã Nông sản Langbiang', tax: '5801462379', verification: 'REJECTED', status: 'ACTIVE',
      address: 'Thôn Đa Thọ, X. Xuân Thọ, TP. Đà Lạt, Lâm Đồng',
      rejection: 'Mã số thuế trên giấy chứng nhận không khớp với thông tin tra cứu từ cơ quan thuế. Vui lòng tải lại bản scan rõ nét.' } },
  S6: { role: 'SHIPPER', phone: '0900000008', email: 'khoa.ly.shop@gmail.com', name: 'Lý Minh Khoa',
    address: '72 Lê Văn Việt, P. Hiệp Phú, TP. Thủ Đức, TP. Hồ Chí Minh', status: 'ACTIVE', createdDays: -1, ekyc: 'PENDING' },
  S7: { role: 'SHIPPER', phone: '0900000009', email: 'tuan.mai.kd@gmail.com', name: 'Mai Anh Tuấn',
    address: '18 Trần Phú, P. Lộc Thọ, TP. Nha Trang, Khánh Hòa', status: 'INACTIVE', createdDays: -33, ekyc: 'REJECTED' },

  C1: { main: true, role: 'CARRIER', phone: '0900000010', email: 'phuc.tran@phucanlogistics.vn', name: 'Trần Văn Phúc',
    address: '128 Quốc lộ 1A, P. Bình Hưng Hòa B, Q. Bình Tân, TP. Hồ Chí Minh', status: 'ACTIVE', createdDays: -115,
    ekyc: 'VERIFIED', ekycMethod: 'NFC_AUTO',
    company: { name: 'Công ty TNHH Vận tải Phúc An', tax: '0314762851', verification: 'VERIFIED', status: 'ACTIVE',
      address: '128 Quốc lộ 1A, P. Bình Hưng Hòa B, Q. Bình Tân, TP. Hồ Chí Minh' } },
  C2: { role: 'CARRIER', phone: '0900000011', email: 'manh.hoang@bacnamexpress.vn', name: 'Hoàng Đức Mạnh',
    address: 'Số 6 Ngô Gia Tự, P. Đức Giang, Q. Long Biên, Hà Nội', status: 'ACTIVE', createdDays: -100,
    ekyc: 'VERIFIED', ekycMethod: 'NFC_AUTO',
    company: { name: 'Công ty TNHH Vận tải Bắc Nam Express', tax: '0106728419', verification: 'VERIFIED', status: 'ACTIVE',
      address: 'Số 6 Ngô Gia Tự, P. Đức Giang, Q. Long Biên, Hà Nội' } },
  C3: { role: 'CARRIER', phone: '0900000012', email: 'tai.nguyen@mekongtrans.vn', name: 'Nguyễn Hữu Tài',
    address: 'Lô 22A, KCN Trà Nóc 1, P. Trà Nóc, Q. Bình Thủy, Cần Thơ', status: 'ACTIVE', createdDays: -98,
    ekyc: 'VERIFIED', ekycMethod: 'NFC_AUTO',
    company: { name: 'Công ty Cổ phần Logistics Mekong Trans', tax: '1801594263', verification: 'VERIFIED', status: 'ACTIVE',
      address: 'Lô 22A, KCN Trà Nóc 1, P. Trà Nóc, Q. Bình Thủy, Cần Thơ' } },
  C4: { role: 'CARRIER', phone: '0900000013', email: 'viet.phan@haiphongsea.vn', name: 'Phan Quốc Việt',
    address: 'Km 6 Đường Đình Vũ, P. Đông Hải 2, Q. Hải An, Hải Phòng', status: 'ACTIVE', createdDays: -105,
    ekyc: 'VERIFIED', ekycMethod: 'LOCAL_NFC_DEVELOPMENT',
    company: { name: 'Công ty TNHH Container Hải Phòng Sea', tax: '0201837465', verification: 'VERIFIED', status: 'ACTIVE',
      address: 'Km 6 Đường Đình Vũ, P. Đông Hải 2, Q. Hải An, Hải Phòng' } },
  C5: { role: 'CARRIER', phone: '0900000014', email: 'son.trinh@vantaitaynguyen.vn', name: 'Trịnh Văn Sơn',
    address: '286 Trường Chinh, P. Trà Bá, TP. Pleiku, Gia Lai', status: 'ACTIVE', createdDays: -3,
    ekyc: 'VERIFIED', ekycMethod: 'NFC_AUTO',
    company: { name: 'Công ty TNHH Vận tải Tây Nguyên', tax: '5901738264', verification: 'PENDING', status: 'ACTIVE',
      address: '286 Trường Chinh, P. Trà Bá, TP. Pleiku, Gia Lai' } },
  C6: { role: 'CARRIER', phone: '0900000015', email: 'hung.do@vantaihungcuong.vn', name: 'Đỗ Văn Hùng',
    address: '91 Phạm Văn Thuận, P. Tân Mai, TP. Biên Hòa, Đồng Nai', status: 'BLOCKED', createdDays: -112,
    ekyc: 'EXPIRED', ekycMethod: 'NFC_AUTO',
    company: { name: 'Công ty TNHH Vận tải Hùng Cường', tax: '3603927518', verification: 'EXPIRED', status: 'SUSPENDED',
      address: '91 Phạm Văn Thuận, P. Tân Mai, TP. Biên Hòa, Đồng Nai',
      rejection: 'Giấy phép kinh doanh vận tải đã hết hạn; tài khoản bị khóa sau nhiều chuyến giao trễ nghiêm trọng.' } },
  // Newly registered carrier: active login, no eKYC capture and no business verification submitted yet.
  C7: { role: 'CARRIER', phone: '0900000016', email: 'nhan.vo.vantai@gmail.com', name: 'Võ Thành Nhân',
    address: '54 Nguyễn Văn Linh, P. Tân Thuận Tây, Q. 7, TP. Hồ Chí Minh', status: 'ACTIVE', createdDays: -0.2 },
};
export const MAIN_IDS = { A1: uid('acct:A1'), S1: uid('acct:S1'), C1: uid('acct:C1') };
for (const [k, a] of Object.entries(ACCOUNTS)) a.id = uid('acct:' + k), a.key = k;
export const acct = (k) => ACCOUNTS[k];
export const SHIPPERS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'];
export const CARRIERS = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'];
// Reputation after all seeded late deliveries (see TRIPS lateness): 100 minus points of tiers 1..n (5, 5, 10).
export const REPUTATION = { C1: 95, C2: 90, C3: 100, C4: 65, C5: 100, C6: 40 };

// Places with real coordinates (user-confirmed), contact person and phone at each site.
export const PLACES = {
  HCM_TANBINH: { name: 'Kho Sài Gòn Xanh – KCN Tân Bình', province: 'TP. Hồ Chí Minh', lat: 10.8106, lng: 106.6185,
    address: 'Lô C5, Đường CN13, KCN Tân Bình, P. Tây Thạnh, Q. Tân Phú, TP. Hồ Chí Minh', contact: 'Lê Văn Tâm', phone: '0903418276' },
  HCM_BINHCHANH: { name: 'Kho lạnh Sài Gòn Xanh – Lê Minh Xuân', province: 'TP. Hồ Chí Minh', lat: 10.7442, lng: 106.5476,
    address: 'Lô B2-3, KCN Lê Minh Xuân, X. Tân Nhựt, H. Bình Chánh, TP. Hồ Chí Minh', contact: 'Phạm Thị Hồng', phone: '0937264851' },
  HCM_CATLAI: { name: 'Cảng Cát Lái', province: 'TP. Hồ Chí Minh', lat: 10.7578, lng: 106.7889,
    address: '1295B Nguyễn Thị Định, P. Cát Lái, TP. Thủ Đức, TP. Hồ Chí Minh', contact: 'Điều độ cảng – Trần Minh Khang', phone: '0908172635' },
  HCM_THUDUC: { name: 'Trung tâm phân phối Thủ Đức', province: 'TP. Hồ Chí Minh', lat: 10.8494, lng: 106.7716,
    address: '72 Lê Văn Việt, P. Hiệp Phú, TP. Thủ Đức, TP. Hồ Chí Minh', contact: 'Nguyễn Hoàng Phúc', phone: '0976152843' },
  BD_VSIP: { name: 'Xưởng Gỗ Phương Nam – VSIP I', province: 'Bình Dương', lat: 10.9285, lng: 106.7118,
    address: 'Số 8 Đại lộ Độc Lập, KCN VSIP I, TP. Thuận An, Bình Dương', contact: 'Võ Thanh Tùng', phone: '0918246135' },
  DN_BIENHOA: { name: 'Kho bánh kẹo – KCN Biên Hòa 2', province: 'Đồng Nai', lat: 10.9330, lng: 106.8550,
    address: 'Đường số 3, KCN Biên Hòa 2, P. Long Bình Tân, TP. Biên Hòa, Đồng Nai', contact: 'Trần Thị Kim Oanh', phone: '0945826173' },
  LA_DUCHOA: { name: 'Nhà máy gạo – KCN Đức Hòa 1', province: 'Long An', lat: 10.8820, lng: 106.4210,
    address: 'Lô H5, KCN Đức Hòa 1, X. Đức Hòa Hạ, H. Đức Hòa, Long An', contact: 'Huỳnh Văn Lợi', phone: '0918530274' },
  CT_TRANOC: { name: 'Kho dược Cần Thơ – KCN Trà Nóc', province: 'Cần Thơ', lat: 10.1060, lng: 105.7280,
    address: 'Lô 22A, KCN Trà Nóc 1, P. Trà Nóc, Q. Bình Thủy, Cần Thơ', contact: 'Ngô Thị Bích Ngọc', phone: '0939471526' },
  CT_NINHKIEU: { name: 'Siêu thị Sài Gòn Xanh Ninh Kiều', province: 'Cần Thơ', lat: 10.0341, lng: 105.7852,
    address: '29 Đại lộ Hòa Bình, P. Tân An, Q. Ninh Kiều, Cần Thơ', contact: 'Lâm Quốc Huy', phone: '0907284631' },
  DL_XUANTHO: { name: 'HTX Nông sản Langbiang – Xuân Thọ', province: 'Lâm Đồng', lat: 11.9600, lng: 108.5100,
    address: 'Thôn Đa Thọ, X. Xuân Thọ, TP. Đà Lạt, Lâm Đồng', contact: 'Bùi Văn Lộc', phone: '0973615842' },
  NT_SUOIDAU: { name: 'Trung tâm phân phối Nha Trang – KCN Suối Dầu', province: 'Khánh Hòa', lat: 12.1050, lng: 109.0730,
    address: 'Lô 5, KCN Suối Dầu, X. Suối Tân, H. Cam Lâm, Khánh Hòa', contact: 'Đoàn Minh Trí', phone: '0914637285' },
  DN_HOAKHANH: { name: 'Kho Điện máy Hoàng Long – KCN Hòa Khánh', province: 'Đà Nẵng', lat: 16.0753, lng: 108.1500,
    address: 'Lô A7, KCN Hòa Khánh, Q. Liên Chiểu, Đà Nẵng', contact: 'Huỳnh Gia Bảo', phone: '0935284716' },
  DN_HAICHAU: { name: 'Showroom Nội thất Phương Nam Đà Nẵng', province: 'Đà Nẵng', lat: 16.0472, lng: 108.2110,
    address: '215 Nguyễn Hữu Thọ, P. Hòa Thuận Tây, Q. Hải Châu, Đà Nẵng', contact: 'Nguyễn Thị Thanh Thủy', phone: '0905371846' },
  HN_QUANGMINH: { name: 'Kho tổng Dược Minh Tâm – KCN Quang Minh', province: 'Hà Nội', lat: 21.1880, lng: 105.7640,
    address: 'Lô 12, KCN Quang Minh, TT. Quang Minh, H. Mê Linh, Hà Nội', contact: 'Đặng Thu Trang', phone: '0983517264' },
  HN_LONGBIEN: { name: 'Trung tâm phân phối Sài Gòn Xanh – Long Biên', province: 'Hà Nội', lat: 21.0420, lng: 105.8890,
    address: 'Số 2 Nguyễn Văn Linh, P. Gia Thụy, Q. Long Biên, Hà Nội', contact: 'Vũ Thị Lan Anh', phone: '0961384725' },
  HN_THANHTRI: { name: 'Chợ đầu mối nông sản phía Nam Hà Nội', province: 'Hà Nội', lat: 20.9440, lng: 105.8460,
    address: 'Km 11 Quốc lộ 1A, X. Tứ Hiệp, H. Thanh Trì, Hà Nội', contact: 'Trịnh Văn Quang', phone: '0988251637' },
  HP_DINHVU: { name: 'Cảng Đình Vũ', province: 'Hải Phòng', lat: 20.8389, lng: 106.7650,
    address: 'Km 6 Đường Đình Vũ, P. Đông Hải 2, Q. Hải An, Hải Phòng', contact: 'Điều độ cảng – Phạm Văn Kiên', phone: '0904826351' },
  HP_LECHAN: { name: 'Kho phân phối dược Minh Tâm – Lê Chân', province: 'Hải Phòng', lat: 20.8562, lng: 106.6830,
    address: '124 Nguyễn Đức Cảnh, P. Cát Dài, Q. Lê Chân, Hải Phòng', contact: 'Nguyễn Thị Hạnh', phone: '0936482715' },
  DN_HOACAM: { name: 'Kho vật tư y tế – KCN Hòa Cầm', province: 'Đà Nẵng', lat: 16.0185, lng: 108.1920,
    address: 'Đường số 4, KCN Hòa Cầm, Q. Cẩm Lệ, Đà Nẵng', contact: 'Phan Thị Diệu Linh', phone: '0905612784' },
  BN_VSIP: { name: 'Nhà máy thiết bị y tế – VSIP Bắc Ninh', province: 'Bắc Ninh', lat: 21.1180, lng: 105.9800,
    address: 'Số 15 Đường số 7, KCN VSIP Bắc Ninh, H. Tiên Du, Bắc Ninh', contact: 'Lê Hữu Thành', phone: '0912573846' },
  GL_PLEIKU: { name: 'Kho cà phê Tây Nguyên – Pleiku', province: 'Gia Lai', lat: 13.9833, lng: 108.0000,
    address: '286 Trường Chinh, P. Trà Bá, TP. Pleiku, Gia Lai', contact: 'Rơ Mah Thuận', phone: '0385162749' },
};

// Vehicles per carrier. status follows the fleet review flow.
export const VEHICLES = [
  { key: 'C1V1', carrier: 'C1', plate: '51C-468.25', type: 'TRUCK_MEDIUM', body: 'Thùng kín 8 tấn – Hino FG8J', cap: 8, status: 'VERIFIED', days: -100 },
  { key: 'C1V2', carrier: 'C1', plate: '51D-152.67', type: 'TRUCK_HEAVY', body: 'Thùng mui bạt 15 tấn – Hyundai HD320', cap: 15, status: 'VERIFIED', days: -98 },
  { key: 'C1V3', carrier: 'C1', plate: '51C-739.84', type: 'REFRIGERATED_TRUCK', body: 'Thùng đông lạnh 5 tấn – Isuzu FRR (-18°C)', cap: 5, status: 'VERIFIED', days: -96 },
  { key: 'C1V4', carrier: 'C1', plate: '51C-905.31', type: 'TRUCK_SMALL', body: 'Thùng kín 2,5 tấn – Isuzu QKR', cap: 2.5, status: 'VERIFIED', days: -60 },
  { key: 'C1V5', carrier: 'C1', plate: '51E-226.09', type: 'CONTAINER_TRACTOR', body: 'Đầu kéo Hyundai Xcient + rơ moóc 40 feet', cap: 30, status: 'VERIFIED', days: -40 },
  { key: 'C2V1', carrier: 'C2', plate: '29H-618.42', type: 'TRUCK_HEAVY', body: 'Thùng mui bạt 15 tấn – Hino FL8J', cap: 15, status: 'VERIFIED', days: -95 },
  { key: 'C2V2', carrier: 'C2', plate: '29C-357.19', type: 'TRUCK_MEDIUM', body: 'Thùng kín 9 tấn – Isuzu FVR', cap: 9, status: 'VERIFIED', days: -94 },
  { key: 'C2V4', carrier: 'C2', plate: '29C-842.36', type: 'REFRIGERATED_TRUCK', body: 'Thùng lạnh 6 tấn – Hino FC (2–8°C)', cap: 6, status: 'VERIFIED', days: -80 },
  { key: 'C2V3', carrier: 'C2', plate: '29H-804.56', type: 'SPECIALIZED_TRUCK', body: 'Xe sàn chở máy công trình 20 tấn', cap: 20, status: 'REJECTED', days: -12 },
  { key: 'C3V1', carrier: 'C3', plate: '65C-128.77', type: 'REFRIGERATED_TRUCK', body: 'Thùng lạnh 8 tấn – Hino FG (2–8°C)', cap: 8, status: 'VERIFIED', days: -92 },
  { key: 'C3V2', carrier: 'C3', plate: '65H-045.92', type: 'TRUCK_HEAVY', body: 'Thùng mui bạt 18 tấn – Chenglong', cap: 18, status: 'VERIFIED', days: -91 },
  { key: 'C3V3', carrier: 'C3', plate: '65C-311.08', type: 'TRUCK_MEDIUM', body: 'Thùng kín 6 tấn – Thaco Ollin', cap: 6, status: 'VERIFIED', days: -70 },
  { key: 'C3V4', carrier: 'C3', plate: '65H-117.58', type: 'CONTAINER_TRACTOR', body: 'Đầu kéo Hyundai Xcient + rơ moóc 40 feet', cap: 30, status: 'VERIFIED', days: -60 },
  { key: 'C4V1', carrier: 'C4', plate: '15C-772.13', type: 'CONTAINER_TRACTOR', body: 'Đầu kéo Howo + rơ moóc 40 feet', cap: 32, status: 'VERIFIED', days: -102 },
  { key: 'C4V2', carrier: 'C4', plate: '15H-219.60', type: 'CONTAINER_TRACTOR', body: 'Đầu kéo Freightliner + rơ moóc 20 feet', cap: 28, status: 'VERIFIED', days: -101 },
  { key: 'C5V1', carrier: 'C5', plate: '81C-095.44', type: 'TRUCK_MEDIUM', body: 'Thùng mui bạt 7 tấn – Thaco Auman', cap: 7, status: 'PENDING', days: -2 },
  { key: 'C5V2', carrier: 'C5', plate: '81C-163.28', type: 'TRUCK_SMALL', body: 'Thùng kín 1,9 tấn – Thaco Towner', cap: 1.9, status: 'DRAFT', days: -1 },
  { key: 'C6V1', carrier: 'C6', plate: '60C-487.21', type: 'CONTAINER_TRACTOR', body: 'Đầu kéo Hyundai + rơ moóc 40 feet', cap: 30, status: 'INACTIVE', days: -108 },
  { key: 'C6V2', carrier: 'C6', plate: '60C-552.73', type: 'TRUCK_HEAVY', body: 'Thùng mui bạt 14 tấn – Dongfeng', cap: 14, status: 'INACTIVE', days: -107 },
];
for (const v of VEHICLES) v.id = uid('vehicle:' + v.key);
export const vehicle = (k) => VEHICLES.find((v) => v.key === k);

export const DRIVERS = [
  { key: 'C1D1', carrier: 'C1', name: 'Nguyễn Văn Hậu', phone: '0938571624', license: '790185003421', cls: 'FC', status: 'VERIFIED', days: -99 },
  { key: 'C1D2', carrier: 'C1', name: 'Lê Minh Tuấn', phone: '0909364182', license: '790192007635', cls: 'C', status: 'VERIFIED', days: -99 },
  { key: 'C1D3', carrier: 'C1', name: 'Phạm Quốc Bình', phone: '0965283147', license: '790188012947', cls: 'C', status: 'VERIFIED', days: -95 },
  { key: 'C1D4', carrier: 'C1', name: 'Trương Văn Lực', phone: '0977415286', license: '790195004816', cls: 'B2', status: 'VERIFIED', days: -58 },
  { key: 'C1D5', carrier: 'C1', name: 'Võ Hoàng Nam', phone: '0352816479', license: '790199016253', cls: 'FC', status: 'PENDING', days: -2 },
  { key: 'C2D1', carrier: 'C2', name: 'Đỗ Văn Khánh', phone: '0986127354', license: '010184009372', cls: 'FC', status: 'VERIFIED', days: -94 },
  { key: 'C2D2', carrier: 'C2', name: 'Nguyễn Đức Thắng', phone: '0974836125', license: '010190015284', cls: 'C', status: 'VERIFIED', days: -93 },
  { key: 'C2D3', carrier: 'C2', name: 'Hà Văn Long', phone: '0328461957', license: '010196023617', cls: 'C', status: 'REJECTED', days: -11 },
  { key: 'C3D1', carrier: 'C3', name: 'Lâm Văn Phát', phone: '0939162847', license: '920187004528', cls: 'C', status: 'VERIFIED', days: -90 },
  { key: 'C3D2', carrier: 'C3', name: 'Trần Thanh Sang', phone: '0919357264', license: '920191011736', cls: 'FC', status: 'VERIFIED', days: -90 },
  { key: 'C4D1', carrier: 'C4', name: 'Vũ Văn Hải', phone: '0912846357', license: '310183006129', cls: 'FC', status: 'VERIFIED', days: -101 },
  { key: 'C4D2', carrier: 'C4', name: 'Ngô Quang Huy', phone: '0903572846', license: '310186014382', cls: 'FC', status: 'EXPIRED', days: -100 },
  { key: 'C5D1', carrier: 'C5', name: 'Nguyễn Văn Đạt', phone: '0387524169', license: '640193008254', cls: 'C', status: 'PENDING', days: -2 },
  { key: 'C6D1', carrier: 'C6', name: 'Đinh Công Tráng', phone: '0947163852', license: '750185019473', cls: 'FC', status: 'VERIFIED', days: -106 },
];
for (const d of DRIVERS) d.id = uid('driver:' + d.key);
export const driver = (k) => DRIVERS.find((d) => d.key === k);

// Real goods photos (verified reachable) by category.
const U = (id) => `https://images.unsplash.com/${id}?w=1200&q=80`;
export const IMG = {
  produce: [U('photo-1542838132-92c53300491e'), U('photo-1550989460-0adf9ea622e2')],
  fruit: [U('photo-1610832958506-aa56368176cf')],
  container: [U('photo-1494412651409-8963ce7935a7'), U('photo-1578575437130-527eed3abbec')],
  pallet: [U('photo-1553413077-190dd305871c'), U('photo-1586528116311-ad8dd3c8310d'), U('photo-1616401784845-180882ba9ba8')],
  cartons: [U('photo-1580674285054-bed31e145f59'), U('photo-1566576721346-d4a3b4eaeb55')],
  furniture: [U('photo-1555041469-a586c61ea9bc')],
  pharma: [U('photo-1587854692152-cbe660dbde88')],
  machine: [U('photo-1513828583688-c52646db42da')],
  truck: [U('photo-1601584115197-04ecc0da31d7'), U('photo-1519003722824-194d4455a60c')],
  fashion: [U('photo-1607082348824-0a96f2a4b9da')],
};
