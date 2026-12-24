# KINETIQ — OWNER UAT & PRESENTATION HANDOFF GUIDE (PHASE 9)

> **Dành cho Chủ dự án:** Nguyễn Trọng Tuấn (`github.com/Shuuma4869`)  
> **Nhánh làm việc:** `nguyen-trong-tuan/frontend-demo`  
> **Danh mục ký duyệt thủ công:** [`docs/UAT_CHECKLIST.md`](../UAT_CHECKLIST.md) (giữ nguyên toàn bộ `NOT TESTED` để chủ dự án tự đánh giá)

---

## 1. Triển khai Vercel & Khởi chạy cục bộ

> **Lưu ý Vercel (`https://kinetiqfit.vercel.app/`):** Trong lần audit trực tiếp ngày 24/12/2026, Vercel đang deploy từ nhánh cũ `main` (`2c7b311`, chưa có Card Studio 3D & Member sidebar mới) và thiếu `vercel.json` nên truy cập thẳng `/membership-collection`, `/member/collection`, `/facility` trả về HTTP 404. File [`vercel.json`](../../vercel.json) đã được bổ sung sẵn. Vui lòng vào **Vercel Project Settings → Git → Production Branch** chọn **`nguyen-trong-tuan/frontend-demo`** rồi **Redeploy** để link live đồng bộ toàn bộ bản mới.

```powershell
# 1. Cài đặt sạch theo lockfile (nếu mới clone)
npm ci

# 2. Khởi chạy bản production bundle đúng như bản đã kiểm thử E2E
npm run build
npx vite preview --port 4173 --host 127.0.0.1
# Mở trình duyệt tại: http://127.0.0.1:4173

# Hoặc chạy dev server có HMR
npm run dev
```

---

## 2. Tài khoản Demo nhanh (Quick-Login trên `/login`)

| Vai trò | Email | Trọng tâm kiểm tra UAT |
|---|---|---|
| **Hội viên (`MEMBER`)** | `member@kinetiq.demo` (`Hoàng Gia Linh · APEX`) | Coverflow, Card Studio 360° cá nhân hóa, Guest Pass, đặt máy Reformer cuối `#7/7`, hủy `>4h` vs `<4h`, checkout chiết khấu hạng |
| **Lễ tân (`RECEPTIONIST`)** | `reception@kinetiq.demo` | Check-in QR & Guest Pass (`GP-...`), Đặt hộ 2 cột, CRM Lead & Tập thử, xem hội viên `KNTQ-0045` (`SUSPENDED`) |
| **Huấn luyện viên (`TRAINER`)** | `trainer@kinetiq.demo` (`Lê Bảo Ngọc`) | Điểm danh `ses_pilates_demo13` (hội viên + khách thử), kiểm chứng bị chặn ở lớp HLV khác (`ses_gym_demo17`), báo hỏng thiết bị |
| **Kế toán (`ACCOUNTANT`)** | `finance@kinetiq.demo` | Hóa đơn kèm snapshot hạng thẻ, thu hộ, hoàn tiền một phần/toàn phần (`TERMINATED`), xuất CSV |
| **Quản lý (`MANAGER`)** | `manager@kinetiq.demo` | Dashboard KPI thực thu, Không gian 3D/2D + nút bật/tắt `Lớp phủ`, Bảo trì & Impact Case, Hạng thẻ 3D & khóa/đính chính hồ sơ tư vấn, Cài đặt Trung tâm (`attendanceCloseAfterMinutes`) |
| **Quản trị Hệ thống (`SYSTEM_ADMIN`)** | `admin@kinetiq.demo` | DemoClock, trình chạy `DEMO-01..24`, Export/Import Snapshot JSON, Phân quyền RBAC (`/admin/staff`) |

---

## 3. 7 Điểm nhấn Kiểm chứng Nhanh cho Phase 9 (5–8 phút)

1. **Public Photography & Solar Velocity (`/`, `/membership-collection`):** Kiểm tra 100% ảnh studio nét (0 lỗi 404 trong DevTools Network), 4 thẻ Coverflow đồng nhất 1:1 với Card Studio 360° (cả huy hiệu nổi, chip 6 chân, viền vàng APEX), chính sách APEX yêu cầu tối thiểu 1 gói `ELITE`, đủ 4 thẻ chính sách cố định (Freeze/Renewal/Upgrade/Cancellation), xoay thẻ 3D bằng chuột & phím mũi tên (`← → ↑ ↓`, `R`, `Space`).
2. **Không gian 3D Blender 5.3 + Lớp phủ GLSL Bật/Tắt (`/management/facility`):** Xác nhận mô hình kiến trúc Blender sắc nét, bấm nút **`Lớp phủ: Bật / Tắt`** để thấy ngay lớp màu trạng thái công suất đặt lịch (`Xanh ngọc <40%`, `Vàng Solar 40–84%`, `Đỏ >100%`) bật/tắt tức thì trên sàn gỗ/cao su mà không che mất máy Reformer, thử chuyển đổi `3D ↔ 2D` và bấm vào máy `REF-08` (bảo trì).
3. **Guest Pass 14-điểm & Chặn thiếu thiết bị:** Tạo Guest Pass lớp Reformer -> đưa máy được cấp vào bảo trì -> thử Check-in tại `/reception/check-in` -> hệ thống chặn nguyên tử, giữ nguyên trạng thái & không trừ lượt.
4. **Hồ sơ Tư vấn Khóa & Đính chính Có kiểm toán (`/management/membership-identity` → tab `Chính sách 4 Hạng`):** Hoàn tất 1 yêu cầu tư vấn -> kiểm tra nhãn `Đã khóa`, thử bấm **`Đính chính / Mở lại`**, nhập lý do kiểm toán và xác nhận lịch sử `amendments` được lưu.
5. **An toàn Hồ sơ Tạm khóa (`/management/members/mem_045`):** Mở hồ sơ `Ngô Hoàng Hưng (KNTQ-0045)` -> xác nhận hiển thị đầy đủ 360° không crash, có nút `Mở khóa tài khoản`.
6. **Chặn Điểm danh chéo HLV:** Đăng nhập `trainer@kinetiq.demo`, truy cập lớp của HLV khác -> hệ thống chặn quyền rõ ràng (không lộ mã nội bộ `DEMO-17`).
7. **Tự kiểm tra Thiết bị Thật (Human-Only Checks):**
   - Kiểm tra độ mượt 60fps khi xoay 3D trên GPU thật của máy trình chiếu.
   - Bật âm thanh trên thanh công cụ và nghe thử hiệu ứng chọn thẻ / check-in trên loa thật.
   - Rà soát và điền cột `Owner Result` trong [`docs/UAT_CHECKLIST.md`](../UAT_CHECKLIST.md).
