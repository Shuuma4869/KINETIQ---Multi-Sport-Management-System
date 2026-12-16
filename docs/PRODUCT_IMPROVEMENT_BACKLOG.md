# KINETIQ — Backlog Cải tiến Sản phẩm Mở (Product Improvement Backlog)

> **Dự án:** KINETIQ — Multi-Sport Management System (Solar Velocity Edition)  
> **Chủ dự án / Tác giả:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)  
> **Nhánh phát triển:** `nguyen-trong-tuan/frontend-demo`  
> **Nguyên tắc:** Đây là backlog **MỞ** phục vụ các vòng cải tiến frontend tiếp theo dựa trên phản hồi kiểm thử thủ công (Owner UAT). Chưa áp dụng đóng băng tính năng (no feature freeze / no release freeze).

---

## 1. Các hạng mục Nghiệp vụ & Workflow có thể mở rộng (Business & Workflow)

| ID | Hạng mục | Mô tả hiện tại & Khoảng trống / Cơ hội cải tiến | Ưu tiên | Trạng thái |
| :--- | :--- | :--- | :---: | :---: |
| `BACKLOG-BIZ-01` | **UI Đổi lịch tập (Reschedule UI)** | Domain gateway đã có hàm nguyên tử `serviceGateway.rescheduleBooking` (giữ nguyên booking cũ nếu buổi mới không hợp lệ), cần bổ sung nút + Dialog **Đổi lịch** trực tiếp trên `/member/bookings` và `/member/appointments` để người dùng cuối thao tác không cần tự hủy rồi đặt lại | `P1` | `OPEN` |
| `BACKLOG-BIZ-02` | **Lịch lặp lại theo chuỗi (Recurring Series UI)** | Kiểu dữ liệu `ScheduleSeries` đã có trong domain nhưng màn hình `/management/schedule` hiện tạo từng buổi rời; có thể bổ sung form tạo chuỗi buổi học hằng tuần và sửa 1 buổi vs toàn chuỗi | `P1` | `OPEN` |
| `BACKLOG-BIZ-03` | **Sửa / Điều chỉnh điểm danh sau chốt có Audit** | Cho phép quản lý hoặc HLV đính chính trạng thái điểm danh có lý do bắt buộc và hoàn/khấu trừ chênh lệch credit minh bạch trên ledger | `P2` | `AWAITING OWNER FEEDBACK` |
| `BACKLOG-BIZ-04` | **Xuất / Nhập Snapshot JSON trong `/admin`** | Bổ sung nút xuất file JSON toàn bộ trạng thái `IndexedDB` và khôi phục lại từ snapshot để chủ dự án lưu nhiều kịch bản UAT khác nhau | `P2` | `OPEN` |
| `BACKLOG-BIZ-05` | **Bộ chọn khung giờ PT 1-1 trực quan** | Trên `/member/appointments`, hiển thị các khung giờ rảnh thực tế của HLV đã lọc sẵn xung đột thay vì nhập giờ tự do rồi báo lỗi | `P2` | `AWAITING OWNER FEEDBACK` |

---

## 2. Giao diện, Trải nghiệm & Khả năng tiếp cận (UI/UX, Visual, A11y)

| ID | Hạng mục | Mô tả cải tiến tiềm năng | Ưu tiên | Trạng thái |
| :--- | :--- | :--- | :---: | :---: |
| `BACKLOG-UI-01` | **Phản hồi chi tiết Solar Velocity & Micro-interactions** | Đợi chủ dự án đánh giá mật độ thông tin, độ tương phản vàng Solar (`#FFD43B`) trên các thẻ nổi bật và kích thước font bảng số liệu trên `/management/*` | `P2` | `AWAITING OWNER FEEDBACK` |
| `BACKLOG-UI-02` | **Tối ưu lịch tuần/tháng dạng Calendar Grid** | Trên `/management/schedule` và `/timetable`, bổ sung tùy chọn xem lưới tuần/ngày kéo thả hoặc nhóm cột theo khung giờ bên cạnh danh sách thẻ | `P2` | `AWAITING OWNER FEEDBACK` |
| `BACKLOG-UI-03` | **Kiểm tra chuyên sâu Keyboard & Screen Reader** | Bổ sung `aria-live` cho toast/thông báo, focus trap toàn bộ drawer phụ và kiểm tra WCAG AA trên mọi trạng thái badge | `P2` | `OPEN` |
| `BACKLOG-UI-04` | **Bản địa hóa VI/EN toàn diện** | Rà soát một số chuỗi phụ kỹ thuật (`Station:`, nhãn bộ lọc hoặc mã enum trong audit log) để dịch đồng nhất hoàn toàn sang tiếng Việt | `P2` | `OPEN` |

---

## 3. Hiệu năng Bundle & Kỹ thuật Frontend (Performance & Engineering)

| ID | Hạng mục | Hiện trạng & Đề xuất | Ưu tiên | Trạng thái |
| :--- | :--- | :--- | :---: | :---: |
| `BACKLOG-PERF-01` | **Tách nhỏ hơn chunk `analytics` (`Recharts` `421 kB`) và `index` (`695 kB`)** | Route-level `React.lazy` đã giảm chunk chính từ `~2.02 MB` xuống `695 kB` (`210 kB` gzip) và tách riêng `ThreeFacilityScene` (`575 kB`); có thể tách thêm `manualChunks` (`react-vendor`, `lucide`, `domain-seed`) qua `build.rolldownOptions` nếu muốn chunk chính `< 400 kB` | `P2` | `PARTIAL` |
| `BACKLOG-PERF-02` | **Mở rộng E2E Browser Test đa luồng (Playwright/Vitest Browser)** | Hiện đã kiểm chứng Chrome CDP 10 bước + 6 độ rộng; có thể đưa bộ script browser E2E vào npm script chuyên biệt | `P2` | `OPEN` |
| `BACKLOG-PERF-03` | **Chuyển `eslint` thực thụ thay vì `lint: tsc --noEmit`** | Thiết lập ESLint + `eslint-plugin-react-hooks` để bắt lỗi hooks & code style tự động bên cạnh TypeScript strict | `P3` | `OPEN` |

---

## 4. Giới hạn Mô phỏng & Hạng mục Giai đoạn Backend (Deferred Architecture)

| ID | Hạng mục | Phạm vi ngoài Frontend Prototype | Trạng thái |
| :--- | :--- | :--- | :---: |
| `BACKLOG-BE-01` | **6 Microservices + PostgreSQL per Service** | Tách 6 dịch vụ (`Identity`, `Membership`, `Operations`, `Billing`, `Notification`, `Reporting`) theo [`docs/architecture/FRONTEND_TO_BACKEND_HANDOFF.md`](./architecture/FRONTEND_TO_BACKEND_HANDOFF.md) | `DEFERRED (NEXT PHASE)` |
| `BACKLOG-BE-02` | **Xác thực JWT / OAuth2 & RBAC Server-side** | Hash mật khẩu bcrypt/argon2, phát hành JWT + refresh cookie thay thế đăng nhập mô phỏng client | `DEFERRED (NEXT PHASE)` |
| `BACKLOG-BE-03` | **Cổng thanh toán & Webhook thực tế** | Tích hợp VNPay / MoMo / VietQR API thật, xác minh chữ ký webhook & idempotency phía server | `DEFERRED (NEXT PHASE)` |
| `BACKLOG-BE-04` | **Transactional Outbox, RabbitMQ & Concurrency Lock** | Khóa bi quan / lạc quan (`SELECT FOR UPDATE` / `version`) và Saga cho đặt máy cuối đồng thời đa người dùng | `DEFERRED (NEXT PHASE)` |
