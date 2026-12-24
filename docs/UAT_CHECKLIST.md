# KINETIQ — Danh mục Kiểm thử Nghiệm thu Thủ công dành cho Chủ dự án (Owner UAT Checklist)

> **Dự án:** KINETIQ — Multi-Sport Management System (Solar Velocity Edition)  
> **Chủ dự án / Người nghiệm thu:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)  
> **Nhánh kiểm thử:** `nguyen-trong-tuan/frontend-demo` (Phase 4 Active Checkpoint)  
> **Trạng thái hiện tại:** `ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`  
> **Quy ước kết quả:** Chỉ có chủ dự án mới đánh dấu `PASS` / `FAIL` / `NEEDS IMPROVEMENT` / `BLOCKED`. Toàn bộ mục hiện được giữ nguyên trạng thái **`NOT TESTED`**.

Hướng dẫn chi tiết thao tác từng mã kiểm thử xem tại [`docs/UAT_GUIDE.md`](./UAT_GUIDE.md).

---

## 1. Bảng Kiểm thử Chi tiết theo Phân hệ & Luồng Liên kết

| Test ID | Phân hệ | Vai trò | Mục tiêu kiểm thử | Kết quả kỳ vọng | Owner Result | Owner Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- |
| `UAT-PUB-01` | Public Website | `PUBLIC` | Trang chủ, điều hướng, Solar Velocity, VI/EN, âm thanh, Footer/About | Hiển thị sắc nét, không tràn ngang `360..1920px`, attribution `Nguyen Trong Tuan` | `NOT TESTED` | |
| `UAT-PUB-02` | Public Website | `PUBLIC` | Bộ môn, lịch công khai, HLV, bảng giá & 3D/2D `/facility` | Dùng dữ liệu thật (`REF-08` bảo trì -> `6/7`), 3D/2D tải mượt không chồng lấn | `NOT TESTED` | |
| `UAT-PUB-03` | Public & Security | `PUBLIC` | Đăng ký tập thử `/trial` & chặn truy cập trực tiếp route nội bộ | Sinh Lead thật trong CRM; truy cập `/management` hoặc `/finance` bị chặn | `NOT TESTED` | |
| `UAT-MEM-01` | Member Portal | `MEMBER` | Tổng quan ví gói, chi tiết sổ cái bucket & thẻ QR check-in | Cân bằng phương trình sổ cái; đủ profile, thông báo, lịch sử thanh toán | `NOT TESTED` | |
| `UAT-MEM-02` | Member Booking | `MEMBER` | Chọn gói ưu tiên & đặt máy Reformer cuối (`#7/7`) | Giữ đúng 1 máy trống, `available -1`, `reserved +1`, ngăn đặt vượt sức chứa | `NOT TESTED` | |
| `UAT-MEM-03` | Member Cancel | `MEMBER` | Hủy đặt chỗ trước hạn `>4h` vs trễ hạn `<4h` | Dialog giải thích rõ chính sách; đúng hạn hoàn lượt, muộn khấu trừ lượt | `NOT TESTED` | |
| `UAT-MEM-04` | Waitlist | `MEMBER` | Tham gia waitlist (0 credit), chấp nhận hoặc từ chối Offer | Join 0 trừ lượt; Accept đặt chỗ; Decline đẩy ngay ứng viên FIFO kế tiếp | `NOT TESTED` | |
| `UAT-MEM-05` | Personal Training | `MEMBER` | Đặt lịch PT 1-1, kiểm tra xung đột & Hủy lịch PT 1-1 | Đặt không trùng HLV/hội viên; Hủy trước hạn hoàn 100% lượt | `NOT TESTED` | |
| `UAT-MEM-06` | Checkout | `MEMBER` | Thanh toán 3 bước: Fail Simulation & Success (VietQR/VNPAY OTP) | Fail không cấp lượt (`FAILED`); Success cấp gói + hóa đơn `PAID` + ledger `ISSUE` | `NOT TESTED` | |
| `UAT-MEM-07` | Membership Identity | `MEMBER` | Coverflow + Card Studio 360°, phát hành/hủy Guest Pass & gửi `TierServiceRequest` | Thẻ hiển thị đúng hạng hợp đồng; Guest Pass lớp giữ máy thực tế & hoàn hạn mức khi hủy | `NOT TESTED` | |
| `UAT-MGT-01` | Management | `MANAGER` | Dashboard, Trung tâm tác vụ & Audit Logs | Tách bạch occupancy vật lý vs bookings, KPI khớp dữ liệu store | `NOT TESTED` | |
| `UAT-MGT-02` | CRM & Members | `MANAGER` | Xử lý Lead, Hồ sơ 360, Bảo lưu (Freeze) & Mở lại (Resume) | Convert Lead tránh trùng; Freeze nhả booking; Resume cộng đúng số ngày | `NOT TESTED` | |
| `UAT-MGT-03` | Plan Versioning | `MANAGER` | Phát hành phiên bản gói `v2` | Hợp đồng `v1` cũ giữ nguyên lượt & giá snapshot, không bị ghi đè | `NOT TESTED` | |
| `UAT-MGT-04` | Scheduling | `MANAGER` | Tạo lịch, phát hiện trùng HLV/Phòng, hủy lớp từ trung tâm | Chặn trùng giờ HLV; hủy lớp hoàn 100% lượt và báo khách | `NOT TESTED` | |
| `UAT-MGT-05` | Facility & Maint | `MANAGER` | Bảo trì `REF-01`, xử lý Impact Case, khôi phục `REF-08` & 3D/2D | Sinh WorkOrder + ImpactCase rõ ràng, không xóa ngầm booking, đồng bộ 3D/2D | `NOT TESTED` | |
| `UAT-MGT-06` | Master Data & Reports | `MANAGER` | Bộ môn, Dịch vụ, HLV, Nhân sự, Báo cáo & Xuất CSV | Tìm kiếm/lọc/phân trang/export hoạt động thật | `NOT TESTED` | |
| `UAT-REC-01` | Reception Gate | `RECEPTIONIST` | QR Check-in (`0` class credit), chặn trùng, tài khoản khóa, Check-out | Phân biệt Visit vs Class Arrival; chặn double check-in/out & `SUSPENDED` | `NOT TESTED` | |
| `UAT-REC-02` | Reception POS | `RECEPTIONIST` | Đăng ký hội viên tại quầy, bán gói POS & đặt chỗ hộ | Dữ liệu đồng bộ tức thì sang Member Portal, Finance & Management | `NOT TESTED` | |
| `UAT-TRN-01` | Trainer Portal | `TRAINER` | Lịch dạy mobile/tablet, điểm danh `PRESENT`/`NO_SHOW` & RBAC chéo | Điểm danh tiêu thụ đúng 1 lần; bị chặn khi truy cập lớp HLV khác (`DEMO-17`) | `NOT TESTED` | |
| `UAT-TRN-02` | Trainer Ops | `TRAINER` | Lịch hẹn PT 1-1 & báo hỏng thiết bị tại lớp | Phiếu báo hỏng tạo WorkOrder nhìn thấy ngay ở cổng Quản lý | `NOT TESTED` | |
| `UAT-FIN-01` | Finance | `ACCOUNTANT` | Hóa đơn, thu hộ, hoàn tiền giới hạn cap, hoàn 100% hủy gói, CSV | Chặn hoàn vượt cap; hoàn 100% -> `TERMINATED` + thu hồi lượt chưa dùng | `NOT TESTED` | |
| `UAT-ADM-01` | Admin & Demo | `SYSTEM_ADMIN` | RBAC matrix, DemoClock, chạy `DEMO-01..24`, Reset dữ liệu | Tiến giờ idempotent; Reset khôi phục sạch về trạng thái gốc | `NOT TESTED` | |
| `UAT-E2E-01` | Cross-Module | Nhiều vai trò | Hành trình đầy đủ Visitor → Lead → Gói 8 lượt → Đặt máy #7 → Điểm danh | Mọi chỉ số lượt (`7 avail / 0 resv / 1 consumed`), tài chính & F5 khớp 100% | `NOT TESTED` | |
| `UAT-E2E-02` | Cross-Module | Nhiều vai trò | Lớp đầy → Waitlist (0 credit) → Hủy >4h → Offer 30p → Hết hạn DemoClock | Seat hold không bị cướp; hết hạn tự đẩy sang ứng viên tiếp theo | `NOT TESTED` | |
| `UAT-E2E-03` | Cross-Module | Nhiều vai trò | HLV báo hỏng / Quản lý bật bảo trì trên lớp đang full → Xử lý Impact Case | Quản lý xử lý được booking dư, hoàn lượt và đồng bộ 3D/2D | `NOT TESTED` | |
| `UAT-E2E-04` | Cross-Module | Nhiều vai trò | Freeze → Chặn đặt chỗ khi bảo lưu → Resume → Đặt chỗ bình thường | Trạng thái `FROZEN` chặn đúng quy tắc và mở lại chuẩn xác | `NOT TESTED` | |
| `UAT-E2E-05` | Cross-Module | Nhiều vai trò | Hoàn tiền 100% chấm dứt gói + F5 IndexedDB + kiểm tra RBAC 7 vai trò | State bền vững qua refresh; không rò rỉ dữ liệu hay quyền giữa các role | `NOT TESTED` | |

---

## 2. Khung Đánh giá & Phản hồi Cải tiến của Chủ dự án

Chủ dự án có thể ghi chú trực tiếp cảm nhận ở đây để làm đầu vào cho vòng phát triển kế tiếp (xem danh sách đề xuất mở tại [`docs/PRODUCT_IMPROVEMENT_BACKLOG.md`](./PRODUCT_IMPROVEMENT_BACKLOG.md)):

| Khía cạnh đánh giá | Mức hài lòng (1–5) | Điểm cần giữ lại | Điểm muốn sửa / bổ sung thêm |
| :--- | :---: | :--- | :--- |
| **Nghiệp vụ & Tính đúng đắn (Business Logic)** | _/5_ | | |
| **Tính đầy đủ quy trình (Workflow Completeness)** | _/5_ | | |
| **Giao diện & Bảng màu Solar Velocity** | _/5_ | | |
| **Bố cục, Mật độ thông tin & Typography** | _/5_ | | |
| **Độ mượt Tương tác, Chuyển động & Phản hồi** | _/5_ | | |
| **Hiệu năng & Tốc độ phản hồi** | _/5_ | | |
| **Tính thực tế của Dữ liệu mẫu (600 hội viên, 373 buổi)** | _/5_ | | |
| **Responsive Mobile / Tablet / Desktop** | _/5_ | | |
| **Âm thanh Web Audio & 3D/2D Facility Twin** | _/5_ | | |
| **Tài liệu & Hướng dẫn kiểm thử** | _/5_ | | |
