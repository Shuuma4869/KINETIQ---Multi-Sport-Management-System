# KINETIQ — Báo cáo Kiểm chứng Độc lập & Sẵn sàng Kiểm thử Chủ dự án (Frontend UAT Readiness)

- **Dự án:** KINETIQ — Multi-Sport Management System (`Solar Velocity Edition`)
- **Tác giả & Phát triển:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Nhánh phát triển:** `nguyen-trong-tuan/frontend-demo` (đổi tên từ `feat/phase2-frontend-completion`, giữ nguyên lịch sử commit gốc từ `2c7b311`)
- **Trạng thái mục tiêu:** **`READY FOR OWNER UAT — ACTIVE FRONTEND DEVELOPMENT`**
- **Tuyên bố phạm vi:** Đây **không phải** bản đóng băng phát hành (release freeze), **không phải** bản chốt tính năng (feature freeze), và **không phải** nghiệm thu cuối cùng. Toàn bộ hạng mục kiểm thử thủ công của chủ dự án tại [`docs/UAT_CHECKLIST.md`](../UAT_CHECKLIST.md) vẫn giữ nguyên ở trạng thái `NOT TESTED` cho tới khi chủ dự án trực tiếp kiểm tra và phản hồi.

---

## 1. Đánh giá Độc lập 11 Cổng Chất lượng (`GATE-01 .. GATE-11`)

| Gate | Tiêu chí kiểm chứng | Trạng thái | Bằng chứng quan sát trực tiếp |
| :--- | :--- | :---: | :--- |
| **`GATE-01`** | **Cài đặt tái lập & Lockfile (`npm`)** | **PASS** | `npm install` chạy chuẩn với [`package-lock.json`](../../package-lock.json) không cần `--legacy-peer-deps`; đã bổ sung `react-is@^19.0.0`, đồng bộ `esbuild@^0.28.0` với Vite 8, xóa `bun.lock` xung đột, thêm `author`, `engines` (`node >= 22.12.0`, `npm >= 10.0.0`) và `packageManager`. |
| **`GATE-02`** | **TypeScript, Lint, Build & Production Preview** | **PASS** | `npm run typecheck` (`0` lỗi), `npm run lint` (`0` lỗi), `npm run build` hoàn tất trong `1.30s` (`vite v8.4.4`, `2,818` modules), `vite preview` chạy sạch tại `:4173`. Chunk JS khởi đầu đã giảm từ `~2.02 MB` xuống **`695.03 kB` (`210.05 kB` gzip)** nhờ route-level `React.lazy` + tách riêng `ThreeFacilityScene` (`575.15 kB`). |
| **`GATE-03`** | **Toàn vẹn Miền & Sổ cái (Domain Integrity)** | **PASS** | **5/5 file Vitest · 34/34 tests PASS** (`7.90s`): bảo toàn sổ cái (`Available + Reserved + Consumed + Forfeited + Expired = Initial + NetAdjustments`) khớp `0/808` bucket seed lệch; chặn tài khoản khóa; idempotency đặt chỗ/mua gói/PT/hoàn tiền; hoàn 100% chấm dứt gói; đổi lịch nguyên tử bảo toàn booking cũ khi thất bại (`rescheduleBooking`); sửa `367` bucket lệch, `28` gói `EXPIRED` còn lượt và `8` booking `FROZEN` trong seed. |
| **`GATE-04`** | **Hành trình Khách hàng E2E qua Trình duyệt** | **PASS** | Đã kiểm chứng Chrome Headless CDP trên ứng dụng chạy thật (`:3000` và `:4173`): hành trình 10 bước từ `/trial` → Reception convert Lead → Checkout VietQR 3 bước → Đặt máy cuối `#7/7` tại `ses_pilates_demo04` → QR Check-in (`0` class credit) & chặn trùng → HLV `PRESENT` & chặn quyền chéo (`DEMO-17`) → Hoàn tiền một phần → F5 giữ bền vững qua `IndexedDB`. |
| **`GATE-05`** | **Đầy đủ Màn hình & Quy trình Frontend** | **PASS** | Toàn bộ routes trong [`AppRouter.tsx`](../../src/app/router/AppRouter.tsx) đều gắn với state thật của `KinetiqServiceGateway` (được kiểm kê tại [`ROUTE_INVENTORY.md`](./ROUTE_INVENTORY.md)). Đã bổ sung thêm thao tác Hủy lịch PT 1-1 trên `/member/appointments`, bộ lọc `ACCEPTED` + nút từ chối waitlist, và sửa hiển thị động số buổi tập trong Admin Reset Dialog. |
| **`GATE-06`** | **Thẩm mỹ Solar Velocity, Responsive & 3D/2D** | **PASS** | Đạt chuẩn bảng màu `#FFFFFF / #F7F8FA / #E9EAEE / #17181C / #FFD43B`, `0` tràn ngang qua `360..1920px`, bổ sung nav tablet (`768–1023px`) cho `MemberLayout`, loại bỏ chồng lấn 5 khu & trạm `PT-RIG` trên `FloorPlan2D`, và giữ đầy đủ 18 ảnh chụp màn hình thật tại [`docs/screenshots/`](../screenshots/). |
| **`GATE-07`** | **Độ tin cậy Demo & Bền vững Dữ liệu** | **PASS** | `IndexedDB` (`kinetiq_solar_db`) + fallback `localStorage`, phục hồi an toàn nếu dữ liệu hỏng, Reset xác nhận trả lại trạng thái chuẩn (`600` hội viên, `18` HLV, `9` nhân sự, `8` gói, `5` khu `850 m²`, `28` thiết bị, `373` buổi tập, `1.084` booking ban đầu), `DemoClock` không cho tua ngược gây sai lệch, 7 tài khoản demo hoạt động đầy đủ. |
| **`GATE-08`** | **Chuẩn hóa Attribution & Môi trường Git** | **PASS** | Nhánh làm việc `nguyen-trong-tuan/frontend-demo`, cấu hình `git config --local user.name "Nguyen Trong Tuan"`, cập nhật attribution về **Nguyen Trong Tuan** (`github.com/Shuuma4869`) trong `README.md`, `package.json`, `metadata.json`, Footer và trang `/about`; vẫn giữ nguyên vẹn lịch sử commit gốc và không ép đẩy/tạo PR/merge vào `main`. |
| **`GATE-09`** | **Tài liệu Hướng dẫn & Backlog Mở cho Chủ dự án** | **PASS** | Đã hoàn thiện [`docs/UAT_GUIDE.md`](../UAT_GUIDE.md), [`docs/UAT_CHECKLIST.md`](../UAT_CHECKLIST.md), [`docs/PRODUCT_IMPROVEMENT_BACKLOG.md`](../PRODUCT_IMPROVEMENT_BACKLOG.md), cập nhật [`README.md`](../../README.md) và [`FRONTEND_TO_BACKEND_HANDOFF.md`](../architecture/FRONTEND_TO_BACKEND_HANDOFF.md). |
| **`GATE-10`** | **Ranh giới Phạm vi Frontend Prototype** | **PASS** | Không triển khai backend Spring Boot, PostgreSQL, RabbitMQ hay thanh toán/JWT thật; giữ minh bạch mọi giới hạn mô phỏng để sẵn sàng sang giai đoạn backend khi chủ dự án duyệt. |
| **`GATE-11`** | **Nghiệm thu Thủ công của Chủ dự án (Owner UAT)** | **PENDING** | Chờ chủ dự án **Nguyen Trong Tuan** tự kiểm thử trực tiếp trên giao diện, đánh dấu kết quả trong [`docs/UAT_CHECKLIST.md`](../UAT_CHECKLIST.md) và quyết định hướng cải tiến tiếp theo. |

---

## 2. Ma trận Xác minh 24 Kịch bản Demo (`DEMO-01 .. DEMO-24`)

Tất cả 24 kịch bản được kiểm thử thực thi tự động trong `domain.test.ts` (test #22) và hỗ trợ chạy từng kịch bản kèm nút nhảy vai trò tại `/admin`:

| Mã | Mục tiêu nghiệp vụ | Vai trò xác minh | Domain | Integration | Browser / UI | Ghi chú / Giới hạn |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| `DEMO-01` | Đăng ký tập thử công khai sinh `Lead NEW` | `PUBLIC` → `RECEPTIONIST` | `PASS` | `PASS` | `PASS` | Lưu tại `IndexedDB` cục bộ |
| `DEMO-02` | Lễ tân chuyển đổi Lead & phát hiện trùng SĐT/Email | `RECEPTIONIST` | `PASS` | `PASS` | `PASS` | Cho phép link hoặc tạo mới có kiểm soát |
| `DEMO-03` | Thanh toán 3 bước cấp gói, Invoice `PAID`, Ledger `ISSUE` | `MEMBER` | `PASS` | `PASS` | `PASS` | Thanh toán mô phỏng VietQR/VNPAY OTP `123456` |
| `DEMO-04` | Lớp Pilates giới hạn `7/8` máy do `REF-08` bảo trì | `MANAGER` / `PUBLIC` | `PASS` | `PASS` | `PASS` | Sức chứa tính động theo thiết bị đạt chuẩn |
| `DEMO-05` | Đặt máy cuối `#7/7`, giữ 1 credit & khóa máy cụ thể | `MEMBER` | `PASS` | `PASS` | `PASS` | Single-browser atomicity via `cloneState` |
| `DEMO-06` | Tham gia Waitlist với `0` credit bị giữ | `MEMBER` | `PASS` | `PASS` | `PASS` | Hỗ trợ chọn lọc trạng thái & từ chối offer |
| `DEMO-07` | Hủy trước 4h hoàn lượt & phát hành Offer 30 phút (`BookingHold`) | `MEMBER` | `PASS` | `PASS` | `PASS` | Check exact cutoff boundary trong test |
| `DEMO-08` | Tiến `DemoClock +35m` làm Offer hết hạn & chuyển người sau | `SYSTEM_ADMIN` | `PASS` | `PASS` | `PASS` | Idempotent khi tiến thời gian nhiều lần |
| `DEMO-09` | Chặn hội viên gói `EXPIRED` đặt chỗ (`MEMBERSHIP_EXPIRED`) | `MANAGER` | `PASS` | `PASS` | `PASS` | Seed đã dọn sạch các gói expired còn dư lượt |
| `DEMO-10` | Chặn trùng lịch HLV (`TRAINER_UNAVAILABLE`) | `MANAGER` | `PASS` | `PASS` | `PASS` | Kiểm tra giao khoảng thời gian kèm buffer |
| `DEMO-11` | Đánh dấu hỏng `REF-01` sinh `WorkOrder` + `ImpactCase` & đổi 3D/2D | `MANAGER` | `PASS` | `PASS` | `PASS` | Không xóa ngầm booking khi vượt sức chứa |
| `DEMO-12` | Quét QR check-in (`0` class credit) & chặn quét trùng | `RECEPTIONIST` | `PASS` | `PASS` | `PASS` | QR mô phỏng bằng mã/chọn nhanh trên UI |
| `DEMO-13` | HLV điểm danh `PRESENT` tiêu thụ đúng `1` credit | `TRAINER` | `PASS` | `PASS` | `PASS` | Có kiểm tra cửa sổ giờ điểm danh & idempotency |
| `DEMO-14` | Chốt `NO_SHOW` (>30p sau giờ học) khấu trừ credit (`FORFEIT`) | `TRAINER` | `PASS` | `PASS` | `PASS` | Chặn đảo ngược trạng thái sau chốt |
| `DEMO-15` | Thanh toán lỗi giữ `PENDING_PAYMENT` & `0` credit | `MEMBER` | `PASS` | `PASS` | `PASS` | Hóa đơn `FAILED` không cộng vào doanh thu thực |
| `DEMO-16` | Nâng phiên bản gói `v2` bảo toàn hợp đồng `v1` cũ | `MANAGER` | `PASS` | `PASS` | `PASS` | Dùng snapshot phiên bản trên `Membership` |
| `DEMO-17` | Chặn HLV điểm danh lớp không được phân công (`PERMISSION_DENIED`) | `TRAINER` | `PASS` | `PASS` | `PASS` | Kiểm tra cả ở tầng service lẫn route UI |
| `DEMO-18` | Báo cáo vận hành & tài chính tách bạch doanh thu ròng + CSV | `ACCOUNTANT` / `MANAGER` | `PASS` | `PASS` | `PASS` | Tính trực tiếp từ store, không hard-code |
| `DEMO-19` | Bảo lưu gói (`Freeze`) nhả sạch booking tương lai về ví | `MANAGER` | `PASS` | `PASS` | `PASS` | Đã sửa dữ liệu seed không còn booking treo khi frozen |
| `DEMO-20` | Mở lại gói (`Resume`) kéo dài hạn đúng số ngày bảo lưu | `MANAGER` | `PASS` | `PASS` | `PASS` | Cộng chính xác khoảng thời gian tạm dừng |
| `DEMO-21` | Đặt lịch PT 1-1 kiểm tra xung đột phòng/HLV & Hủy lịch PT | `MEMBER` | `PASS` | `PASS` | `PASS` | Đã bổ sung nút hủy PT 1-1 & test idempotency PT |
| `DEMO-22` | Hoàn tiền có cap & hoàn 100% chấm dứt gói + thu hồi lượt | `ACCOUNTANT` | `PASS` | `PASS` | `PASS` | Kiểm tra vượt cap + `TERMINATED` trên test suite |
| `DEMO-23` | Hoàn tất bảo trì `REF-08` mở lại `8/8` máy Pilates | `MANAGER` | `PASS` | `PASS` | `PASS` | Cập nhật tức thì ở 3D/2D và trang chi tiết lớp |
| `DEMO-24` | Trung tâm hủy buổi tập hoàn 100% lượt & báo học viên | `MANAGER` | `PASS` | `PASS` | `PASS` | Có dialog xác nhận & rollback sạch nếu lỗi |
