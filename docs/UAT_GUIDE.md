# KINETIQ — Hướng dẫn Kiểm thử Thủ công dành cho Chủ dự án (Owner UAT Guide)

> **Dự án:** KINETIQ — Multi-Sport Management System (Solar Velocity Edition)  
> **Tác giả & Phát triển (Author & Developer):** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)  
> **Nhánh phát triển hiện tại:** `nguyen-trong-tuan/frontend-demo`  
> **Trạng thái:** `READY FOR OWNER UAT — ACTIVE FRONTEND DEVELOPMENT` (Mở hoàn toàn cho phản hồi, chỉnh sửa giao diện, bổ sung tính năng và điều chỉnh nghiệp vụ từ chủ dự án; chưa đóng băng tính năng).

---

## A. Khởi động & Môi trường Kiểm thử

### A.1. Yêu cầu môi trường & Lệnh chạy thực tế
- **Node.js:** `>= 22.12.0` (đã xác minh trên Node `v25.8.1`)
- **npm:** `>= 10.0.0` (đã xác minh trên npm `11.11.0`, dùng chuẩn [`package-lock.json`](../package-lock.json) — không cần `--legacy-peer-deps`)

```bash
# 1. Cài đặt phụ thuộc sạch từ lockfile
npm install

# 2. Chạy server phát triển (Development Server)
npm run dev
# Truy cập: http://localhost:3000/

# 3. Hoặc đóng gói và chạy bản xem trước Production (Preview)
npm run build
npm run preview
# Truy cập: http://localhost:4173/
```

> Lưu ý: Phiên bản frontend chạy **độc lập trên trình duyệt** (`IndexedDB` `kinetiq_solar_db` + `localStorage` fallback), **không cần backend Java Spring Boot, PostgreSQL hay API key bên ngoài**.

### A.2. Tài khoản Demo & Đổi vai trò nhanh
Tất cả 7 tài khoản dùng chung mật khẩu demo `KinetiqDemo#2026`. Tại `/login`, bạn có thể nhập tay hoặc bấm vào khung **Quick Demo Account Switcher**:

| Vai trò (Role) | Email đăng nhập | Cổng làm việc sau đăng nhập | Phạm vi chính |
| :--- | :--- | :--- | :--- |
| **MEMBER** | `member@kinetiq.demo` | `/member` | Hồ sơ Hoàng Gia Linh (`mem_001`), ví gói, đặt lớp, PT 1-1, waitlist, checkout |
| **MANAGER** | `manager@kinetiq.demo` | `/management` | Bảng điều hành, CRM, hội viên, lịch tập, bảo trì, cấu hình gói, báo cáo |
| **RECEPTIONIST** | `reception@kinetiq.demo` | `/reception` | Tiếp nhận lead, đăng ký hội viên, bán gói POS, đặt chỗ hộ, QR check-in/out |
| **TRAINER** | `trainer@kinetiq.demo` | `/trainer` | HLV Lê Bảo Ngọc (`trn_01`): lịch dạy, điểm danh lớp, PT 1-1, báo hỏng thiết bị |
| **ACCOUNTANT** | `finance@kinetiq.demo` | `/finance` | Hóa đơn, thu hộ/POS, duyệt hoàn tiền, báo cáo doanh thu ròng & xuất CSV |
| **SYSTEM_ADMIN** | `admin@kinetiq.demo` | `/admin` | Nhân sự, Audit Log, DemoClock, chạy nhanh `DEMO-01..24`, Reset dữ liệu |
| **PUBLIC** | _(Chưa đăng nhập)_ | `/` | Website giới thiệu, bộ môn, lịch công khai, bảng giá, đăng ký tập thử |

### A.3. Khôi phục dữ liệu mẫu & Điều khiển DemoClock
- **Khôi phục dữ liệu (Reset Demo Data):** Đăng nhập `admin@kinetiq.demo` → `/admin` → nút **Khôi phục dữ liệu demo gốc (Reset Demo Data)** → xác nhận trên hộp thoại. Toàn bộ trạng thái được đặt lại về trạng thái chuẩn (`600` hội viên, `18` HLV, `9` nhân sự, `8` gói hội viên, `5` phân khu `850 m²`, `28` thiết bị với `REF-08` bảo trì, `373` buổi tập, `1.084` lượt đặt chỗ ban đầu).
- **Điều khiển đồng hồ nghiệp vụ (`DemoClock`):** Tại `/admin` (chỉ hiển thị quyền điều khiển thời gian cho Quản trị / Điều hành) có các nút tiến thời gian (`+15m`, `+35m`, `+4h`, `+1 ngày`, `+7 ngày` hoặc đồng bộ thời gian thực). Không hỗ trợ tua ngược thời gian để tránh sai lệch sổ cái và trạng thái không thể đảo ngược.

---

## B. Kiểm thử Website Công khai (Public Website)

### `UAT-PUB-01` — Trang chủ & Điều hướng chuẩn Solar Velocity
- **Mục tiêu:** Đánh giá ấn tượng đầu tiên, tốc độ tải, bảng màu Solar Velocity, nhận diện thương hiệu và điều hướng.
- **Tài khoản:** Khách (`PUBLIC`, chưa đăng nhập).
- **Trạng thái đầu:** Mặc định sau Reset.
- **Thao tác:**
  1. Mở `/` trên desktop (`1440px`) và mobile (`390px`).
  2. Kiểm tra thanh điều hướng trên cùng, nút chuyển ngôn ngữ `VI/EN`, nút bật/tắt âm thanh, Hero section, khối bộ môn, HLV, bảng giá và Footer (kiểm tra attribution `Nguyen Trong Tuan`).
  3. Mở `/about` để xem trang giới thiệu và thông tin tác giả.
- **Kỳ vọng:** Không có ảnh vỡ, không tràn ngang ở mọi kích thước màn hình, Footer và About hiển thị tác giả `Nguyen Trong Tuan`.
- **Khôi phục:** Không làm thay đổi dữ liệu.

### `UAT-PUB-02` — Khám phá Bộ môn, Lịch công khai & So sánh Gói tập
- **Mục tiêu:** Đảm bảo dữ liệu lịch, HLV và giá gói đồng bộ 100% với trạng thái nghiệp vụ thật.
- **Tài khoản:** `PUBLIC`.
- **Thao tác:**
  1. Vào `/disciplines` → chọn `/disciplines/pilates-reformer`.
  2. Vào `/timetable` (hoặc `/classes`), thử bộ lọc bộ môn và ngày. Kiểm tra lớp Pilates 18:00 hiển thị đúng sức chứa `6/7` (do `REF-08` bảo trì).
  3. Vào `/trainers` → chọn một HLV để mở `/trainers/:id`.
  4. Vào `/membership-plans` xem bảng so sánh gói tập.
  5. Vào `/facility` để thử chuyển đổi **3D Spatial** ↔ **2D Plan** và **Lớp phủ mật độ**.
- **Kỳ vọng:** 3D viewer tải động khi vào `/facility`, chọn `REF-08` hiển thị `UNDER_MAINTENANCE`, chọn chuyển 2D Plan không có chữ hay trạm thiết bị chồng lấn.

### `UAT-PUB-03` — Đăng ký tập thử (`/trial`) & Bảo vệ Route phân quyền
- **Mục tiêu:** Lead đăng ký ngoài website phải đi thẳng vào CRM chung; khách vãng lai không thể truy cập route nội bộ.
- **Tài khoản:** `PUBLIC`.
- **Thao tác:**
  1. Vào `/trial`, điền họ tên, SĐT/email mới, chọn bộ môn, tick đồng ý điều khoản và gửi.
  2. Mở trực tiếp `/management` hoặc `/finance` trên thanh địa chỉ trình duyệt.
- **Kỳ vọng:** Form gửi báo thành công kèm mã Lead; truy cập trực tiếp `/management` hoặc `/finance` bị chặn và điều hướng về `/login` hoặc `/unauthorized`.

---

## C. Kiểm thử Cổng Hội viên (Member Portal — `/member/*`)

### `UAT-MEM-01` — Trang chủ Hội viên, Ví gói & Thẻ QR Check-in
- **Tài khoản:** `member@kinetiq.demo` (`mem_001` — Hoàng Gia Linh).
- **Trạng thái đầu:** Sau Reset.
- **Thao tác:**
  1. Kiểm tra `/member` (tổng quan gói hiện hành, lịch sắp tới, thông báo).
  2. Vào `/member/memberships` → chọn chi tiết một gói (`/member/memberships/:id`) để xem sổ cái lượt tập (`ISSUE`, `RESERVE`, `RELEASE`, `CONSUME`, `FORFEIT`, `EXPIRE`).
  3. Vào `/member/check-in` để kiểm tra thẻ QR (`QR-KNTQ-0001`).
  4. Vào `/member/profile`, `/member/settings`, `/member/payments`, `/member/notifications`.
- **Kỳ vọng:** Phương trình bảo toàn lượt (`Available + Reserved + Consumed + Forfeited + Expired = Initial + NetAdjustments`) khớp hoàn toàn; thông tin cá nhân và lịch sử thanh toán nhất quán.

### `UAT-MEM-02` — Đặt chỗ Lớp học, Chọn gói ưu tiên & Đặt máy Reformer cuối (`DEMO-05`)
- **Tài khoản:** `member@kinetiq.demo`.
- **Trạng thái đầu:** Sau Reset (`DemoClock` `09:00`, lớp `ses_pilates_demo04` lúc `18:00` còn `1/7` máy).
- **Thao tác:**
  1. Vào `/member/explore` → tìm lớp Pilates 18:00 hoặc mở `/member/classes/ses_pilates_demo04`.
  2. Nếu tài khoản có nhiều gói hợp lệ, kiểm tra dropdown **Chọn gói hội viên áp dụng** (`preferredMembershipId`).
  3. Bấm **Xác nhận đặt chỗ ngay**.
  4. Kiểm tra lại `/member/bookings` và `/member/memberships/:id`.
- **Kỳ vọng:** Booking thành công (`7/7`), gán đúng 1 máy Reformer khả dụng, `reservedCredits` tăng `+1` và `availableCredits` giảm `-1` trên sổ cái.

### `UAT-MEM-03` — Hủy đặt chỗ đúng hạn / trễ hạn (`CANCELLED_TIMELY` vs `CANCELLED_LATE`)
- **Tài khoản:** `member@kinetiq.demo` (hoặc phối hợp `/admin` đổi giờ).
- **Thao tác:**
  1. Trên `/member/bookings`, nhấn **Hủy đặt chỗ** đối với lớp vừa đặt lúc `DemoClock 09:00` (> 4h trước `18:00`). Đọc hộp thoại cảnh báo chính sách hoàn 100% lượt → Xác nhận.
  2. (Tùy chọn test hủy muộn): Đặt lại một lớp, sang `/admin` tiến `DemoClock` đến còn `< 4h` trước giờ học, quay lại `/member/bookings` bấm **Hủy đặt chỗ** để kiểm tra hộp thoại cảnh báo đỏ và việc khấu trừ lượt (`forfeitedCredits`).
- **Kỳ vọng:** Hủy đúng hạn hoàn 100% lượt về `availableCredits`; hủy muộn ghi nhận `forfeitedCredits +1` và cảnh báo rõ ràng trước khi xác nhận.

### `UAT-MEM-04` — Danh sách chờ (Waitlist) & Chấp nhận / Từ chối Offer (`/member/waitlist`)
- **Tài khoản:** `member@kinetiq.demo` (hoặc đặt `7/7` bằng lễ tân trước rồi đăng nhập hội viên khác / dùng `DEMO-06..08`).
- **Thao tác:**
  1. Khi một lớp đầy (`7/7`), bấm **Tham gia Danh sách chờ (0 trừ lượt)**. Kiểm tra số dư gói không thay đổi.
  2. Khi có chỗ trống và nhận được Offer, vào `/member/waitlist`, thử lọc tab, bấm **Từ chối (Decline)** hoặc **Chấp nhận (Accept Offer)**.
- **Kỳ vọng:** Tham gia waitlist không trừ lượt; chấp nhận offer trừ/giữ đúng 1 lượt và tạo booking `CONFIRMED`; từ chối offer đẩy quyền ưu tiên sang người xếp hàng tiếp theo.

### `UAT-MEM-05` — Đặt & Hủy lịch PT 1-1 (`/member/appointments`)
- **Tài khoản:** `member@kinetiq.demo` (mua trước gói có PT/All-Access nếu gói hiện tại chưa bao gồm `APPOINTMENT`) hoặc hội viên có quyền PT.
- **Thao tác:**
  1. Vào `/member/appointments` → chọn dịch vụ PT, chọn HLV đủ chuyên môn, chọn ngày/giờ rảnh → **Xác nhận lịch hẹn 1-1**.
  2. Thử đặt một khung giờ trùng lịch của chính mình hoặc trùng lịch HLV để kiểm tra cảnh báo xung đột.
  3. Tại danh sách **Lịch hẹn 1-1 của bạn**, bấm nút **Hủy lịch** và xác nhận trên hộp thoại.
- **Kỳ vọng:** Đặt lịch thành công sinh session `APPOINTMENT` và giữ 1 lượt; đặt trùng bị từ chối rõ ràng; hủy lịch trước hạn hoàn lại 100% lượt.

### `UAT-MEM-06` — Quy trình Mua gói 3 bước & Thanh toán lỗi (`/member/checkout`)
- **Tài khoản:** `member@kinetiq.demo`.
- **Thao tác:**
  1. Vào `/member/memberships` → chọn gói *Pilates 8 Buổi* → **Mua gói** (`/member/checkout?plan=plan_pilates_8`).
  2. Bước 1: Kiểm tra giá, thuế VAT 8% và điều khoản gói bất biến.
  3. Bước 2: Thử **Simulate Declined** (thanh toán thất bại) để xác minh không cấp lượt, sau đó thử thanh toán **VietQR** hoặc **VNPAY 3DS OTP (`123456`)** thành công.
- **Kỳ vọng:** Thanh toán thất bại ghi hóa đơn `FAILED` và `0` lượt cấp; thanh toán thành công kích hoạt gói, tạo `Invoice PAID` và sổ cái `ISSUE +8`.

---

## D. Kiểm thử Cổng Quản lý (Management Workspace — `/management/*`)

### `UAT-MGT-01` — Bảng điều hành, Trung tâm Tác vụ & Nhật ký Audit
- **Tài khoản:** `manager@kinetiq.demo`.
- **Thao tác:** Kiểm tra `/management` (KPI, biểu đồ công suất/doanh thu), `/management/tasks`, `/management/notifications`, `/management/audit`.
- **Kỳ vọng:** Các chỉ số tách biệt rõ **hiện diện vật lý tại trung tâm** (active visits) với **số lượt booking tương lai**, không có số ngẫu nhiên tách rời store.

### `UAT-MGT-02` — CRM Leads & Hồ sơ Hội viên 360 (`/management/leads`, `/management/members`)
- **Tài khoản:** `manager@kinetiq.demo`.
- **Thao tác:**
  1. Vào `/management/leads`, tìm lead đã đăng ký ở `UAT-PUB-03`, ghi chú chăm sóc, lên lịch tập thử, đánh dấu hoàn thành và chuyển đổi thành hội viên.
  2. Vào `/management/members`, thử tìm kiếm/lọc/phân trang/mở chi tiết `/management/members/:id`, kiểm tra sửa thông tin, bảo lưu (**Freeze**) và mở lại (**Resume**) gói hội viên.
- **Kỳ vọng:** Freeze hủy sạch booking tương lai kèm hoàn lượt; Resume kéo dài hạn `endsAt` đúng bằng số ngày đã bảo lưu.

### `UAT-MGT-03` — Phiên bản Gói tập bất biến (`/management/plans`)
- **Tài khoản:** `manager@kinetiq.demo`.
- **Thao tác:** Vào `/management/plans/plan_pilates_8` → tạo/phát hành phiên bản `v2` với giá hoặc số lượt mới. Kiểm tra lại gói cũ của `mem_001`.
- **Kỳ vọng:** Khách hàng mới thấy `v2`; hợp đồng `v1` đã mua trước đó giữ nguyên số lượt và giá cũ (`planVersionId` snapshot).

### `UAT-MGT-04` — Điều phối Lịch tập, Xung đột HLV/Phòng & Hủy lớp từ Trung tâm
- **Tài khoản:** `manager@kinetiq.demo`.
- **Thao tác:**
  1. Vào `/management/schedule`, tạo buổi học mới; thử gán trùng giờ HLV `trn_01` vào lúc `18:00` (đang dạy `ses_pilates_demo04`) để kiểm tra chặn `TRAINER_UNAVAILABLE`.
  2. Vào chi tiết một buổi học (`/management/sessions/:id`), kiểm tra danh sách đặt chỗ và thử nút **Hủy lớp từ trung tâm** (có hộp thoại xác nhận hoàn 100% lượt).
- **Kỳ vọng:** Ngăn gán trùng HLV/phòng; hủy lớp hoàn 100% lượt cho mọi học viên `CONFIRMED` và gửi thông báo.

### `UAT-MGT-05` — Phòng tập, Thiết bị, Bảo trì & Mô hình 3D/2D (`/management/facility`, `/management/equipment`, `/management/maintenance`)
- **Tài khoản:** `manager@kinetiq.demo`.
- **Thao tác:**
  1. Vào `/management/equipment` → đánh dấu `eq_ref_01` (`REF-01`) sang **Bảo trì (`UNDER_MAINTENANCE`)**.
  2. Sang `/management/maintenance` xem work order và impact case sinh ra khi sức chứa máy giảm xuống dưới số lượng đã đặt; thực hiện quyết định xử lý.
  3. Mở `/management/facility` xác minh trạng thái `REF-01` đổi màu đồng bộ trên cả bản đồ 3D và 2D.
  4. Khôi phục `eq_ref_08` (`REF-08`) về **Hoạt động (`OPERATIONAL`)** để kiểm tra năng lực lớp Pilates tăng trở lại `8/8`.
- **Kỳ vọng:** Không tự ý xóa ngầm booking khi hỏng máy; luôn tạo case để quản lý quyết định và hoàn lượt minh bạch.

### `UAT-MGT-06` — Danh mục Bộ môn, Dịch vụ, HLV, Nhân sự & Báo cáo (`/management/reports`)
- **Tài khoản:** `manager@kinetiq.demo`.
- **Thao tác:** Kiểm tra các trang `/management/disciplines`, `/management/services`, `/management/trainers`, `/management/staff`, `/management/bookings`, `/management/waitlist`, `/management/attendance`, `/management/reports` (bao gồm xuất CSV).
- **Kỳ vọng:** Toàn bộ bảng dữ liệu có lọc/tìm kiếm/phân trang hoạt động thật, không còn màn hình giả.

---

## E. Kiểm thử Cổng Lễ tân (Reception Workspace — `/reception/*`)

### `UAT-REC-01` — Quầy Check-in QR / Mã hội viên & Quy tắc Kiểm soát Ra/Vào (`/reception/check-in`)
- **Tài khoản:** `reception@kinetiq.demo`.
- **Thao tác:**
  1. Nhập hoặc chọn mã `QR-KNTQ-0001` (`mem_001`) → **Check-in**. Kiểm tra âm thanh phản hồi và trạng thái lượt lớp (`0` lượt lớp bị trừ).
  2. Bấm Check-in thêm lần nữa cho `mem_001` → phải bị chặn trùng (`DUPLICATE_CHECK_IN`).
  3. Thử check-in cho hội viên hết hạn (`mem_002`), hội viên bị khóa (`SUSPENDED`), hoặc hội viên chỉ mua Pilates vào thẳng khu Gym tự do.
  4. Thử chọn lớp đến (`Class Arrival`) và thao tác **Check-out** (kể cả thử Check-out lặp lại lần 2 để xác nhận bị chặn).
- **Kỳ vọng:** Phân biệt rõ **Vào cổng trung tâm** vs **Đến lớp** vs **Điểm danh HLV**; chặn trùng check-in, chặn check-out 2 lần và chặn tài khoản khóa/sai phạm vi gói.

### `UAT-REC-02` — Lead, Đăng ký Hội viên mới, Bán gói POS & Đặt chỗ hộ
- **Tài khoản:** `reception@kinetiq.demo`.
- **Thao tác:** Thao tác đầy đủ trên `/reception`, `/reception/leads`, `/reception/members`, `/reception/sales`, `/reception/bookings`.
- **Kỳ vọng:** Hội viên mới tạo từ quầy xuất hiện ngay trong danh mục chung `/management/members`; bán gói tại quầy phát sinh hóa đơn & ví lượt tức thì.

---

## F. Kiểm thử Cổng Huấn luyện viên (Trainer Workspace — `/trainer/*`)

### `UAT-TRN-01` — Lịch dạy, Điểm danh Lớp & Tách biệt quyền HLV (`/trainer/*`)
- **Tài khoản:** `trainer@kinetiq.demo` (`trn_01` — Lê Bảo Ngọc).
- **Thao tác:**
  1. Mở `/trainer` và `/trainer/schedule`, kiểm tra trên cả desktop và mobile/tablet (`390px`, `768px`).
  2. Mở lớp được phân công (`/trainer/classes/ses_pilates_demo13`), thử chuyển `DemoClock` (nếu cần từ `/admin`) vào đúng cửa sổ điểm danh, bấm **Có mặt (`PRESENT`)**, kiểm tra lượt chuyển từ `reserved` sang `consumed`.
  3. Thử đánh dấu `NO_SHOW` hoặc bấm hoàn tất buổi học khi còn học viên `PENDING`.
  4. Thử mở đường dẫn trực tiếp tới lớp của HLV khác (`/trainer/classes/ses_gym_demo17`) và thao tác điểm danh → phải bị chặn (`PERMISSION_DENIED`).
- **Kỳ vọng:** HLV chỉ điểm danh đúng lớp của mình; chuyển `PRESENT` chỉ tiêu thụ lượt đúng `1` lần; không thể đảo trạng thái mâu thuẫn sau khi đã chốt.

### `UAT-TRN-02` — Lịch PT 1-1 & Báo hỏng thiết bị tại chỗ (`/trainer/appointments`, `/trainer/profile`)
- **Tài khoản:** `trainer@kinetiq.demo`.
- **Thao tác:** Xem lịch hẹn PT được giao và gửi 1 yêu cầu báo lỗi thiết bị trên `/trainer/profile`.
- **Kỳ vọng:** Phiếu báo hỏng thiết bị sinh ngay `MaintenanceWorkOrder` hiển thị ở cổng Quản lý (`/management/maintenance`).

---

## G. Kiểm thử Cổng Tài chính (Finance Workspace — `/finance/*`)

### `UAT-FIN-01` — Hóa đơn, Thanh toán, Hoàn tiền có Giới hạn & Chấm dứt Gói (`/finance/*`)
- **Tài khoản:** `finance@kinetiq.demo`.
- **Thao tác:**
  1. Kiểm tra `/finance`, `/finance/invoices`, `/finance/payments`.
  2. Vào `/finance/refunds` → duyệt hoàn tiền một phần (vd `300.000 VND`) trên giao dịch hợp lệ → thử hoàn vượt quá số dư còn lại để kiểm tra chặn vượt cap.
  3. Duyệt hoàn tiền **100%** trên một gói mới mua chưa sử dụng hết → kiểm tra gói chuyển `TERMINATED`, booking tương lai tự hủy và số lượt còn lại hết hạn sạch (`EXPIRED`).
  4. Kiểm tra `/finance/reports` và xuất file CSV.
- **Kỳ vọng:** `Net Collected = Gross Collected - Completed Refunds`; hóa đơn lỗi không được tính vào doanh thu thực thu.

---

## H. Kiểm thử Quản trị & Điều phối Demo (Administration — `/admin`)

### `UAT-ADM-01` — Ma trận RBAC, DemoClock, 24 Kịch bản tự động & Reset
- **Tài khoản:** `admin@kinetiq.demo`.
- **Thao tác:**
  1. Mở `/admin`, lọc/tìm kiếm và chạy thử một số kịch bản trong `DEMO-01..DEMO-24`, bấm nút mở thẳng workspace với vai trò tương ứng.
  2. Tiến `DemoClock +35m`, `+1 ngày` và kiểm tra lịch sử audit logs (`/admin/audit`), quản lý nhân sự (`/admin/staff`).
  3. Kiểm tra nút **Reset Demo Data** khôi phục sạch toàn bộ dữ liệu gốc.
- **Kỳ vọng:** Toàn bộ công cụ demo chạy ổn định; member thường không thể mở `/admin` hay chỉnh `DemoClock`.

---

## I. Kịch bản Kiểm thử Liên phân hệ Trọn vòng (Cross-Module E2E Journeys)

| Mã kiểm thử | Luồng liên phân hệ | Tài khoản tham gia | Dữ liệu & Hành vi cần đối chiếu | Khôi phục |
| :--- | :--- | :--- | :--- | :--- |
| **`UAT-E2E-01`** | **Visitor → Lead → Member → Mua gói 8 lượt → Đặt máy #7/7 → Check-in QR → Điểm danh PRESENT → Báo cáo** | `PUBLIC` → `reception` → `member` → `admin` (`DemoClock`) → `trainer` → `finance` | Lead chuyển thành Member không trùng; Payment PAID cấp 8 lượt; Đặt `#7/7` thành `7 avail / 1 resv`; Check-in QR trừ `0` class credit; Điểm danh `PRESENT` thành `7 avail / 0 resv / 1 consumed`; Doanh thu tăng đúng thực thu; F5 giữ nguyên toàn bộ | `/admin` → Reset |
| **`UAT-E2E-02`** | **Lớp đầy → Join Waitlist (0 credit) → Hủy trước 4h → Offer 30p → Hết hạn Offer qua DemoClock** | `reception` / `member` → `admin` | Waitlist giữ `0` credit; Offer khóa tạm 1 chỗ (`BookingHold`); Tiến `+35m` làm offer `EXPIRED` và tự động gửi cho người tiếp theo | `/admin` → Reset |
| **`UAT-E2E-03`** | **Hỏng thiết bị đang có khách đặt (`REF-01`) → Case xử lý quản lý → Hoàn lượt → 3D/2D đồng bộ** | `trainer` → `manager` | Sinh WorkOrder + `MaintenanceImpactCase`; Chặn đặt mới; Giải quyết case hoàn lượt đầy đủ; Bản đồ 3D/2D đổi màu đồng nhất | `/admin` → Reset |
| **`UAT-E2E-04`** | **Bảo lưu gói (Freeze) → Mở lại (Resume) → Kiểm tra quyền đặt lớp** | `manager` → `member` → `admin` | Booking tương lai hủy sạch khi Freeze; không đặt được khi `FROZEN`; Resume cộng đúng số ngày bảo lưu vào `endsAt` | `/admin` → Reset |
| **`UAT-E2E-05`** | **Hoàn tiền 100% chấm dứt gói & Kiểm tra F5 Persistence + Phân quyền chéo** | `finance` → `member` → `trainer` | Hoàn 100% đưa gói sang `TERMINATED`, hủy booking tương lai; F5 trang không mất thay đổi; `member` mở `/management` bị chặn | `/admin` → Reset |
