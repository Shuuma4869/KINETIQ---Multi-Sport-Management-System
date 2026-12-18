<div align="center">
  <img src="./public/assets/aistudio/logo_bbff2cd9.png" alt="KINETIQ — Multi-Sport Management System" width="360" />

  <h1>KINETIQ — Multi-Sport Management System (Solar Velocity Edition)</h1>

  <p>
    <strong>Phân tích, thiết kế và phát triển phần mềm quản lý trung tâm thể thao đa bộ môn trên nền tảng Web sử dụng kiến trúc Microservices</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19.0.1-17181C?style=flat-square&logo=react&logoColor=FFD43B" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.9.3-17181C?style=flat-square&logo=typescript&logoColor=FFD43B" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Vite-8.3-17181C?style=flat-square&logo=vite&logoColor=FFD43B" alt="Vite" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4.3-17181C?style=flat-square&logo=tailwindcss&logoColor=FFD43B" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/Zustand-5.1-17181C?style=flat-square" alt="Zustand" />
    <img src="https://img.shields.io/badge/Three.js-0.187-17181C?style=flat-square&logo=threedotjs&logoColor=FFD43B" alt="Three.js" />
    <img src="https://img.shields.io/badge/Vitest-5.1.2-17181C?style=flat-square&logo=vitest&logoColor=FFD43B" alt="Vitest" />
    <img src="https://img.shields.io/badge/ESLint-10.17-17181C?style=flat-square&logo=eslint&logoColor=FFD43B" alt="ESLint" />
  </p>
</div>

> **Tác giả & Phát triển (Author & Developer):** **Nguyen Trong Tuan** (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)  
> **Đề tài:** Phân tích, thiết kế và phát triển phần mềm quản lý trung tâm thể thao đa bộ môn trên nền tảng Web sử dụng kiến trúc Microservices  
> **Nhánh phát triển hiện tại:** [`nguyen-trong-tuan/frontend-demo`](https://github.com/Shuuma4869/KINETIQ---Multi-Sport-Management-System/tree/nguyen-trong-tuan/frontend-demo)  
> **Trạng thái hiện tại:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

> **Lưu ý về phạm vi và trạng thái hiện tại:**  
> Phiên bản hiện tại là **bản trình diễn Frontend-first đang tiếp tục hoàn thiện (`Active Frontend Development` / sẵn sàng để chủ dự án kiểm thử thủ công UAT)**. Dự án **chưa đóng băng tính năng**, có thể tiếp tục cập nhật giao diện, trải nghiệm và nghiệp vụ theo phản hồi UAT.  
> - **Xác thực và thanh toán đang được mô phỏng** ở phía client (`ONLINE_DEMO_SUCCESS`, `ONLINE_DEMO_FAIL`, VietQR SVG, VNPAY/3DS OTP `123456`, Cash POS) — không kết nối cổng thanh toán thật hay phát hành JWT phía server.  
> - **Lưu trữ dữ liệu chạy trên trình duyệt** thông qua `IndexedDB` (`kinetiq_solar_db`) kèm fallback sang `localStorage` và bộ nhớ tạm (`memory_only`).  
> - **Backend và cơ sở liệu phân tán chưa được triển khai**; kiến trúc **Microservices** là thiết kế mục tiêu cho giai đoạn phát triển tiếp theo.  
> - **Dự án chưa sẵn sàng cho môi trường production.**

---

## Mục lục

- [1. Giới thiệu sản phẩm & Trạng thái phát triển](#1-giới-thiệu-sản-phẩm--trạng-thái-phát-triển)
- [2. Bối cảnh dự án & Các bài toán vận hành thực tế](#2-bối-cảnh-dự-án--các-bài-toán-vận-hành-thực-tế)
- [3. Mục tiêu chiến lược](#3-mục-tiêu-chiến-lược)
- [4. Đối tượng người dùng & Phân quyền (7-Role RBAC)](#4-đối-tượng-người-dùng--phân-quyền-7-role-rbac)
- [5. Tổ chức mô phỏng & Quy mô dữ liệu demo](#5-tổ-chức-mô-phỏng--quy-mô-dữ-liệu-demo)
- [6. Chi tiết các phân hệ nghiệp vụ đã triển khai](#6-chi-tiết-các-phân-hệ-nghiệp-vụ-đã-triển-khai)
- [7. Luồng nghiệp vụ tiêu biểu (Visitor → Membership → Attendance)](#7-luồng-nghiệp-vụ-tiêu-biểu-visitor--membership--attendance)
- [8. Kiến trúc hiện tại (Frontend-First Domain Simulation)](#8-kiến-trúc-hiện-tại-frontend-first-domain-simulation)
- [9. Kiến trúc mục tiêu (Target Microservices Architecture)](#9-kiến-trúc-mục-tiêu-target-microservices-architecture)
- [10. Công nghệ sử dụng thực tế](#10-công-nghệ-sử-dụng-thực-tế)
- [11. Hệ thống thiết kế Solar Velocity & Không gian 3D/2D](#11-hệ-thống-thiết-kế-solar-velocity--không-gian-3d2d)
- [12. Hình ảnh giao diện & Tài nguyên trực quan](#12-hình-ảnh-giao-diện--tài-nguyên-trực-quan)
- [13. Cấu trúc dự án](#13-cấu-trúc-dự-án)
- [14. Hướng dẫn cài đặt và chạy cục bộ](#14-hướng-dẫn-cài-đặt-và-chạy-cục-bộ)
- [15. Tài khoản Demo](#15-tài-khoản-demo)
- [16. Kịch bản trình diễn (24 Scenarios: DEMO-01..DEMO-24)](#16-kịch-bản-trình-diễn-24-scenarios-demo-01demo-24)
- [17. Kiểm thử tự động & Kết quả xác minh thực tế](#17-kiểm-thử-tự-động--kết-quả-xác-minh-thực-tế)
- [18. Tài liệu kỹ thuật đi kèm](#18-tài-liệu-kỹ-thuật-đi-kèm)
- [19. Lộ trình phát triển & Giới hạn đã biết](#19-lộ-trình-phát-triển--giới-hạn-đã-biết)
- [20. Thông tin tác giả & Phát triển](#20-thông-tin-tác-giả--phát-triển)

---

## 1. Giới thiệu sản phẩm & Trạng thái phát triển

**KINETIQ — Multi-Sport Management System** là nền tảng quản lý vận hành trung tâm thể thao đa bộ môn, tích hợp đồng bộ **website tuyển sinh công khai**, **cổng hội viên (Member Portal)** và **5 không gian tác nghiệp chuyên biệt theo vai trò** (`Reception`, `Trainer`, `Finance`, `Management`, `System Admin`).

Hệ thống hỗ trợ quản lý 5 bộ môn (*Gym & Sức mạnh*, *Yoga*, *Pilates Mat*, *Pilates Reformer*, *Shuffle Dance*) cùng dịch vụ *Personal Training 1-1* theo 3 hình thức cung cấp (`OPEN_ACCESS`, `GROUP_CLASS`, `APPOINTMENT`).

### Trạng thái phát triển thực tế trên Frontend

| Hạng mục | Trạng thái hiện tại trong mã nguồn |
| :--- | :--- |
| **Website công khai & Phễu học thử** | Hoàn thiện trên frontend (`/` đến `/trial`, `/policies`, `/faq`, `/facility`), dùng chung dữ liệu thời gian thực từ store |
| **Domain Engine & 20 Business Rules (`BR-01..BR-20`)** | Đã cài đặt bằng TypeScript thuần tại `src/domains/*`, được bảo vệ qua `KinetiqServiceGateway` |
| **7 cổng giao diện phân tách theo vai trò** | Đã triển khai đầy đủ route guards và phân quyền chức năng/dữ liệu (`src/app/router/AppRouter.tsx`) |
| **Mô phỏng không gian 3D/2D & Web Audio** | Đã triển khai Three.js (`ThreeFacilityScene.tsx`), SVG 2D (`FloorPlan2D.tsx`) và `soundEngine.ts` |
| **Thanh toán, xác thực, lưu trữ & đồng bộ đa máy** | **Mô phỏng cục bộ trên trình duyệt** (`IndexedDB` / `localStorage`), chưa có backend/DB/webhook thật |

---

## 2. Bối cảnh dự án & Các bài toán vận hành thực tế

Các phần mềm phòng tập truyền thống thường chỉ xử lý bài toán *check-in vào cửa* hoặc *đặt lịch một studio đơn lẻ*. Khi một tổ hợp thể thao vận hành đồng thời **sàn Gym mở**, **studio độc quyền (Yoga, Dance)**, **studio phụ thuộc thiết bị (Pilates Reformer)** và **lịch hẹn Huấn luyện viên cá nhân (1-on-1 PT)**, các thiết kế CRUD đơn giản dễ gặp 6 lỗi vận hành nghiêm trọng:

1. **Nhầm lẫn giữa ra vào cơ sở và tiêu thụ lượt lớp học:** Hội viên quét mã QR tại quầy lễ tân để vào khu Gym bị trừ nhầm lượt lớp nhóm, hoặc cho phép check-in trùng nhiều lần.
2. **Bán quá số lượng máy khi thiết bị hỏng (Phantom Capacity):** Một máy Pilates Reformer gặp sự cố nhưng lịch lớp vẫn hiển thị đủ 8 chỗ cho phép đặt online.
3. **Sửa gói tập làm hỏng hợp đồng cũ:** Khi quản lý tăng giá hoặc đổi số buổi của gói đang bán, các hội viên đã mua phiên bản cũ bị thay đổi quyền lợi hồi tố.
4. **Xung đột lịch đa tài nguyên:** Trùng phòng độc quyền, trùng HLV giữa lớp nhóm và lịch PT, hoặc bỏ qua thời gian dọn phòng (*cleaning buffer*).
5. **Danh sách chờ giữ lượt sai thời điểm:** Tham gia waitlist đã bị trừ credit trước, hoặc lời mời giữ chỗ hết hạn không giải phóng suất cho người tiếp theo.
6. **Cấp quyền tập trước khi thanh toán hoàn tất:** Giao dịch thanh toán thất bại nhưng hội viên vẫn nhận được gói `ACTIVE` hoặc số dư buổi tập.

---

## 3. Mục tiêu chiến lược

KINETIQ được phân tích và thiết kế theo hướng **Domain-Driven Boundaries** nhằm giải quyết triệt để các bài toán trên trước khi bước vào giai đoạn xây dựng backend:

- **Bảo toàn bất biến quyền tập bằng Sổ giao dịch (Append-only Entitlement Ledger):** Tách biệt `MembershipPlan`, `PlanVersion` (snapshot bất biến), `Membership`, `CreditBucket`, `CreditReservation` và `EntitlementTransaction` (`ISSUE`, `RESERVE`, `RELEASE`, `CONSUME`, `FORFEIT`, `ADJUST`, `EXPIRE`).
- **Tính sức chứa hiệu dụng theo máy khả dụng:** Công thức `EffectiveCapacity = min(AreaCapacity, ConfiguredCapacity, OperationalAvailableEquipment)` ngăn chặn overbooking khi thiết bị bảo trì.
- **Điều phối xung đột đa tài nguyên theo khoảng thời gian:** Kiểm tra đồng thời phòng độc quyền, buffer vệ sinh, chuyên môn HLV, khung giờ làm việc và ngày đóng cửa cơ sở.
- **Tách ranh giới nghiệp vụ tại Service Gateway:** Toàn bộ thao tác thay đổi trạng thái đi qua `KinetiqServiceGateway` (`src/mocks/handlers/serviceGateway.ts`), kiểm tra quyền (`assertCapability`), phạm vi sở hữu (`assertMemberReadScope`, `assertTrainerSessionScope`) và idempotency key thay vì xử lý rời rạc trong UI.
- **Chuẩn bị sẵn cấu trúc tách Microservices:** Các module trong `src/domains/` và hợp đồng API trong `docs/API_CONTRACTS.md` ánh xạ trực tiếp sang các Bounded Context độc lập ở backend.

---

## 4. Đối tượng người dùng & Phân quyền (7-Role RBAC)

Hệ thống áp dụng kiểm soát truy cập theo vai trò (`ROLE_CAPABILITIES` trong `src/domains/identity/rbac.ts`) kết hợp kiểm tra sở hữu đối tượng:

| Vai trò (`Role`) | Cổng truy cập | Nhiệm vụ chính | Ranh giới kiểm soát (`RBAC & Scope`) |
| :--- | :--- | :--- | :--- |
| **Khách truy cập (`PUBLIC`)** | `/`, `/disciplines`, `/timetable`, `/membership-plans`, `/membership-collection`, `/facility`, `/trial`, `/faq`, `/policies` | Xem bộ môn, lịch lớp thực tế, HLV, bảng giá, **Bộ sưu tập Thẻ Kim loại 3D Coverflow & Card Studio 360°**, sơ đồ 3D/2D và đăng ký học thử | `VIEW_PUBLIC`; không truy cập dữ liệu cá nhân hội viên (`KINETIQ SPECIMEN`) |
| **Hội viên (`MEMBER`)** | `/member/*` | Quản lý ví gói tập & sổ giao dịch, đặt/hủy lớp gắn mã máy, nhận offer waitlist, đặt PT 1-1, thanh toán online, mã QR check-in | `MEMBER_PORTAL`, `BOOK_SELF` + `assertMemberReadScope` (chỉ đọc/thao tác hồ sơ của chính mình) |
| **Lễ tân (`RECEPTIONIST`)** | `/reception/*` | Check-in QR/thủ công tại quầy, tra cứu hội viên, xử lý Lead CRM & chống trùng liên hệ, bán gói POS tại quầy, đặt hộ | `CHECK_IN_FACILITY`, `MANAGE_LEADS`, `MANAGE_MEMBERS`, `SELL_MEMBERSHIP`, `BOOK_FOR_MEMBER` |
| **Huấn luyện viên (`TRAINER`)** | `/trainer/*` | Xem lịch dạy & lịch hẹn PT cá nhân, điểm danh (`PRESENT`, `NO_SHOW`, `EXCUSED_ABSENCE`), báo cáo sự cố thiết bị | `MARK_ATTENDANCE`, `REPORT_EQUIPMENT_ISSUE` + `assertTrainerSessionScope` (chỉ lớp được phân công) |
| **Kế toán (`ACCOUNTANT`)** | `/finance/*` | Theo dõi hóa đơn, sổ thu tiền (`/finance/payments`), hàng đợi & sổ hoàn tiền có giới hạn (`/finance/refunds`), xuất báo cáo CSV | `VIEW_FINANCE`, `PROCESS_REFUND`, `APPROVE_REFUND`, `VIEW_ALL_MEMBERS` |
| **Quản lý (`MANAGER`)** | `/management/*` | Điều phối lịch dạy & chuỗi lặp, xuất bản phiên bản gói (`v1 → v2`), bảo trì thiết bị & xử lý ca vượt chỗ, CRM 360°, báo cáo, audit log | Bao gồm các quyền vận hành đa phân hệ và `MANAGE_SCHEDULE`, `EDIT_PLANS`, `MANAGE_MAINTENANCE`, `FREEZE_MEMBERSHIP`, `ADJUST_CREDITS` |
| **Quản trị hệ thống (`SYSTEM_ADMIN`)** | `/admin`, `/admin/staff`, `/admin/audit`, `/admin/settings` | Điều khiển `DemoClock` (tiến thời gian / đồng bộ giờ thực ICT), chạy 24 kịch bản kiểm chứng `DEMO-01..DEMO-24`, quản lý ma trận RBAC, reset seed | `MANAGE_SYSTEM`, `CONTROL_DEMO_CLOCK` cùng toàn bộ quyền vận hành |

---

## 5. Tổ chức mô phỏng & Quy mô dữ liệu demo

Hàm khởi tạo định danh `createSeedDatabase()` (`src/mocks/fixtures/seedData.ts`) sử dụng bộ sinh số giả ngẫu nhiên tất định (*Mulberry32*, seed `20261215`) với mốc thời gian mặc định `DEFAULT_DEMO_CLOCK_ISO = '2026-12-15T09:00:00+07:00'` (một tổ hợp Flagship tại Quận 1, diện tích mô phỏng **850 m²**):

| Thực thể mô phỏng | Quy mô khởi tạo | Ghi chú cấu hình trong `seedData.ts` |
| :--- | :---: | :--- |
| **Hội viên (`members`)** | **600** | `mem_001..mem_600` phủ đầy đủ trạng thái `ACTIVE`, hết hạn, bảo lưu, chờ thanh toán |
| **Gói hội viên (`plans`)** | **8** | `Gym Essential`, `Yoga Flex 12`, `Pilates Reformer 8`, `Dance Pass 10`, `All Access`, `Personal Training 10`, `Off-Peak Morning 30`, `Pilates Reformer Pro 16` |
| **Huấn luyện viên (`trainers`)** | **18** | `trn_01..trn_18` kèm chuyên môn (`qualifiedDisciplineIds`) và khung giờ làm việc |
| **Nhân sự vận hành (`staff`)** | **9** | Gồm Quản lý, Lễ tân, Kế toán, Quản trị hệ thống và đội ngũ vận hành |
| **Khu vực tập (`areas`)** | **5 (~850 m²)** | `Z1-GYM` (320 m², sức chứa 45), `Z2-YOGA` (160 m², 20), `Z3-PIL` (140 m², 14), `Z4-DANCE` (150 m², 22), `Z5-PT` (80 m², 6) |
| **Thiết bị theo dõi (`equipment`)** | **28** | 8 máy Pilates Reformer (`REF-01..REF-08`), 10 thiết bị Gym (6 rack + 4 máy chạy), 4 cụm Yoga, 2 hệ thống âm thanh Dance, 4 trạm PT; trong đó **`REF-08` (`eq_ref_08`) được đặt sẵn `UNDER_MAINTENANCE`** nên lớp Pilates Reformer khởi đầu với sức chứa hiệu dụng `7/8` |
| **Lịch buổi tập (`sessions`)** | **373** | **372** lớp nhóm trong dải `[-18 .. +12]` ngày quanh `DemoClock` + **1** lịch hẹn PT mẫu (`373` buổi tổng cộng) |
| **Lượt đặt chỗ (`bookings`)** | **1,120+** | Đồng bộ `0` sai lệch qua 808 `CreditBucket`, `CreditReservation`, `EntitlementTransaction`, `Order`, `Invoice`, `PaymentTransaction` và `RefundTransaction` |

---

## 6. Chi tiết các phân hệ nghiệp vụ đã triển khai

1. **Public Website & Trial Lead Funnel (`src/pages/public/`, `src/features/trial-registration/`)**
   - Trang chủ 15 phân đoạn giới thiệu bộ môn, lịch lớp thời gian thực theo đồng hồ ICT, giá 8 gói tập từ catalog, 3D/2D tour, 13 câu hỏi FAQ có tìm kiếm, 8 chính sách/SLA và biểu mẫu đăng ký tập thử tạo trực tiếp Lead trạng thái `NEW` kèm thông báo cho Lễ tân.
2. **Identity, RBAC & CRM (`src/domains/identity/rbac.ts`, `src/pages/management/MembersAndCrmPages.tsx`)**
   - Quản lý Lead (`NEW → CONTACTED → TRIAL_SCHEDULED → TRIAL_COMPLETED → CONVERTED` hoặc đóng) với cơ chế phát hiện trùng số điện thoại/email (`DUPLICATE_CONTACT`) và tùy chọn liên kết vào hồ sơ hội viên hiện có (`DEMO-02`).
3. **Membership Plans & Entitlement Ledger (`src/domains/entitlements/ledger.ts`, `src/pages/management/PlansAndCatalogPages.tsx`)**
   - Quản lý phiên bản gói tập bất biến (`PlanVersion` `v1 → v2`): người mua cũ giữ nguyên `pricePaidVnd`, chính sách và số dư lượt trong `CreditBucket`.
   - Hỗ trợ ví đa gói tự động chọn bucket phù hợp nhất khi đặt lịch, bảo lưu (`freezeMembership`) tự hủy các booking tương lai và trả lại lượt, gia hạn lại (`resumeMembership`) cộng bù thời gian bảo lưu vào `endsAt`.
   - Sổ giao dịch append-only ghi nhận `ISSUE`, `RESERVE`, `RELEASE`, `CONSUME`, `FORFEIT`, `ADJUST`, `EXPIRE`.
4. **Scheduling, Conflicts & Equipment Maintenance (`src/domains/scheduling/conflicts.ts`, `src/pages/management/OperationsPages.tsx`)**
   - Tạo lịch đơn lẻ hoặc chuỗi lặp (`ScheduleSeries`), chặn chồng lấn phòng độc quyền + thời gian dọn phòng (`cleaningBufferMinutes`), chặn trùng lịch HLV (`TRAINER_UNAVAILABLE`), kiểm tra chuyên môn và ngày đóng cửa cơ sở (`FacilityClosure`).
   - Khi chuyển thiết bị sang `UNDER_MAINTENANCE`, hệ thống mở `MaintenanceWorkOrder`, tự động chuyển chỗ sang máy dự phòng nếu còn, hoặc sinh `MaintenanceImpactCase` (`PENDING_MANAGER_DECISION`) để quản lý giải quyết (`CANCEL_EXCESS_BOOKINGS`) khi số khách đã đặt vượt sức chứa mới.
5. **Booking Specifications & Waitlist (`src/domains/bookings/specifications.ts`, `src/pages/member/MemberPages.tsx`)**
   - Đánh giá đủ điều kiện đặt chỗ (`evaluateBookingEligibility`), khóa đồng thời 1 credit + 1 máy cụ thể (`allocatedEquipmentId`), chặn đặt trùng (`DUPLICATE_BOOKING`) và trùng giờ cá nhân (`MEMBER_SCHEDULE_CONFLICT`).
   - Hủy trước mốc `4h` hoàn lượt (`TIMELY_RESTORED`) với hộp thoại xác nhận hậu quả lượt tập và tự động phát `WaitlistOffer` + `BookingHold` hiệu lực `30` phút theo thứ tự FIFO (tham gia waitlist không giữ credit trước, hỗ trợ từ chối trực tiếp qua `rejectWaitlistOffer`). Hủy muộn `< 4h` trừ lượt (`LATE_FORFEITED`).
   - Cho phép hội viên sở hữu nhiều gói hợp lệ chọn gói áp dụng trực tiếp khi đặt lịch (`preferredMembershipId`) và kiểm tra cửa sổ đặt trước (`bookingAdvanceDays`).
6. **Facility Check-In & Attendance Settlement (`src/pages/reception/ReceptionPages.tsx`, `src/pages/trainer/TrainerPages.tsx`)**
   - Check-in cổng bằng mã QR (`QR-KNTQ-XXXX`), mã hội viên hoặc SĐT chỉ ghi nhận `FacilityVisit` (`IN_FACILITY`), **không trừ lượt lớp nhóm**, và chặn quét trùng (`DUPLICATE_CHECK_IN`).
   - Điểm danh lớp của HLV bị giới hạn đúng lớp phụ trách (`assertTrainerSessionScope`): `PRESENT` chuyển reservation sang `CONSUME` đúng một lần; `NO_SHOW` (sau 30 phút kể từ giờ bắt đầu) chuyển sang `FORFEIT`; `EXCUSED_ABSENCE` hoàn lại lượt.
7. **Checkout, Billing, Bounded Refunds & Reporting (`src/features/checkout/`, `src/pages/finance/FinancePages.tsx`, `src/domains/reporting/analytics.ts`)**
   - Quy trình thanh toán 3 bước (xem điều khoản & VAT 8% → chọn VietQR SVG / Thẻ VNPAY + OTP `123456` / Tiền mặt POS → phát hành hóa đơn và kích hoạt gói). Thanh toán thất bại (`ONLINE_DEMO_FAIL`) giữ gói ở `PENDING_PAYMENT` và cấp `0` lượt.
   - Kế toán quản lý riêng **Sổ thu tiền (`/finance/payments`)** và **Hàng đợi hoàn tiền (`/finance/refunds`)**, giới hạn số tiền hoàn tối đa theo phần còn lại chưa hoàn (`REFUND_NOT_ALLOWED`), tự động chấm dứt gói & giải phóng booking tương lai khi hoàn tiền 100% (`TERMINATED`), và xuất CSV báo cáo.
   - Báo cáo tính toán động: số hội viên active, hiện diện vật lý trong cơ sở, tỷ lệ lấp đầy lớp theo sức chứa hiệu dụng, tỷ lệ tham gia, doanh thu gộp/hoàn/ròng (`netCollectedVnd`).

---

## 7. Luồng nghiệp vụ tiêu biểu (Visitor → Membership → Attendance)

Biểu đồ dưới đây mô tả hành trình nghiệp vụ xuyên suốt từ lúc khách đăng ký học thử đến khi thanh toán gói, đặt máy Pilates Reformer, check-in quầy lễ tân và quyết toán lượt tập khi điểm danh:

```mermaid
flowchart TD
    V[Khách truy cập Website /trial] -->|Gửi form hợp lệ| L[Tạo Lead NEW trong CRM]
    L -->|Lễ tân kiểm tra trùng SĐT/Email| CONV{Trùng hồ sơ?}
    CONV -- Có --> LINK[Chặn tạo trùng & liên kết Member cũ]
    CONV -- Không --> MEM[Tạo hồ sơ Member mới]

    LINK --> BUY[Checkout 3 bước: Chọn gói & Snapshot PlanVersion]
    MEM --> BUY
    BUY --> PAY{Thanh toán mô phỏng}
    PAY -- Thất bại --> FAIL[Invoice FAILED · Membership PENDING_PAYMENT · 0 Credit]
    PAY -- Thành công --> ACT[Invoice PAID · Membership ACTIVE · Ledger ISSUE]

    ACT --> BOOK[Hội viên đặt lớp Pilates Reformer]
    BOOK --> ELIG{Đủ điều kiện & còn máy?}
    ELIG -- Hết máy --> WL[Vào Waitlist: 0 Credit bị giữ]
    WL -->|Có người hủy >4h| OFFER[Nhận WaitlistOffer + BookingHold 30 phút]
    OFFER -->|Hết hạn DemoClock| EXP[Offer EXPIRED · Mời người kế tiếp]
    OFFER -->|Chấp nhận| RES[Booking CONFIRMED · Gắn mã máy · Ledger RESERVE]
    ELIG -- Còn máy --> RES

    RES --> CHECKIN[Lễ tân quét QR Check-in: 0 lượt lớp bị trừ]
    RES --> CANCEL{Hủy đặt chỗ?}
    CANCEL -- Trước >4h --> REL[TIMELY_RESTORED · Ledger RELEASE]
    CANCEL -- Trong <4h --> FORF1[LATE_FORFEITED · Ledger FORFEIT]

    CHECKIN --> ATT{HLV điểm danh lớp}
    ATT -- PRESENT --> CON[Quyết toán 1 lần · Ledger CONSUME]
    ATT -- NO_SHOW --> FORF2[Quá 30p không đến · Ledger FORFEIT]
    ATT -- EXCUSED --> REL2[Vắng có phép · Ledger RELEASE]
```

---

## 8. Kiến trúc hiện tại (Frontend-First Domain Simulation)

Trong phiên bản hiện tại, toàn bộ logic nghiệp vụ và bất biến miền được cô lập khỏi tầng giao diện React:

```mermaid
flowchart TD
    subgraph Client["Trình duyệt (React 19 SPA)"]
        UI["7 Cổng giao diện theo vai trò<br/>(Public · Member · Reception · Trainer · Finance · Management · Admin)"]
        ST["Zustand Client Store<br/>(src/shared/api/clientStore.ts)"]
        GW["KinetiqServiceGateway<br/>(RBAC · Scope · Idempotency · Transaction Clone)"]
        DOM["Bounded Domain Modules (TypeScript thuần)<br/>identity/rbac · entitlements/ledger · scheduling/conflicts · bookings/specifications · reporting/analytics"]
        PERSIST["Persistence Adapter<br/>(IndexedDB kinetiq_solar_db -> localStorage fallback -> memory_only)"]
    end

    UI -->|Đọc state reactive| ST
    UI -->|Gửi command| GW
    GW -->|Kiểm tra quyền & luật miền| DOM
    GW -->|Commit snapshot & phát thay đổi| ST
    ST -->|Lưu bất đồng bộ| PERSIST
```

- Các module trong `src/domains/*` chỉ chứa hàm đánh giá và biến đổi miền thuần túy.
- `KinetiqServiceGateway` sao chép trạng thái (`structuredClone`), thực thi kiểm tra quyền/luật nghiệp vụ trước khi công bố bản ghi mới, giúp mô phỏng tính nguyên tử trong một trình duyệt đơn lẻ.

---

## 9. Kiến trúc mục tiêu (Target Microservices Architecture)

Theo tài liệu thiết kế tại [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) và đặc tả bàn giao [`docs/architecture/FRONTEND_TO_BACKEND_HANDOFF.md`](./docs/architecture/FRONTEND_TO_BACKEND_HANDOFF.md), khi phát triển lên hệ thống phân tán thực tế, phần `KinetiqServiceGateway` sẽ được thay thế bằng API Gateway định tuyến đến **6 Microservices** theo Bounded Context giao tiếp bất đồng bộ qua **Transactional Outbox + Event Bus (Kafka/RabbitMQ)** và **Saga Orchestration**:

```mermaid
flowchart LR
    SPA["React 19 SPA + Three.js Twin"] --> APIGW["API Gateway / BFF<br/>(JWT Auth · RBAC · Idempotency · Rate Limit)"]

    APIGW --> SVC_ID["1. Identity & People Service<br/>(Accounts · RBAC · Members · Leads)"]
    APIGW --> SVC_MEM["2. Membership & Ledger Service<br/>(Plans · PlanVersions · CreditBuckets · Ledger)"]
    APIGW --> SVC_OPS["3. Operations Service<br/>(Sessions · Bookings · Waitlist · Equipment · Visits)"]
    APIGW --> SVC_BIL["4. Billing Service<br/>(Orders · Invoices · Payments · Refunds)"]
    APIGW --> SVC_NOTI["5. Notification Service<br/>(Inbox · Delivery Rules)"]
    APIGW --> SVC_REP["6. Reporting Service<br/>(CQRS Read Models · KPIs)"]

    SVC_ID --- DB1[(Identity DB)]
    SVC_MEM --- DB2[(Membership DB)]
    SVC_OPS --- DB3[(Operations DB)]
    SVC_BIL --- DB4[(Billing DB)]
    SVC_NOTI --- DB5[(Notification DB)]
    SVC_REP --- DB6[(Reporting DB)]

    SVC_MEM -- "Outbox Events" --> BUS((Event Bus))
    SVC_OPS -- "Outbox Events" --> BUS
    SVC_BIL -- "PaymentSucceeded / Refunded" --> BUS
    BUS --> SVC_MEM
    BUS --> SVC_OPS
    BUS --> SVC_NOTI
    BUS --> SVC_REP
```

---

## 10. Công nghệ sử dụng thực tế

Danh sách công nghệ dưới đây được đối chiếu trực tiếp từ [`package.json`](./package.json) và [`package-lock.json`](./package-lock.json):

| Lớp | Công nghệ & Phiên bản (`package.json`) | Vai trò thực tế trong dự án |
| :--- | :--- | :--- |
| **UI Framework** | `react` (`^19.0.1`), `react-dom` (`^19.0.1`), `react-is` (`^19.0.0`), `react-router-dom` (`^7.18.7`) | Xây dựng SPA đa cổng giao diện và điều hướng phân quyền (`ProtectedRoute`) |
| **Ngôn ngữ & Build** | `typescript` (`^7.0.2`), `vite` (`^8.3.0`), `@vitejs/plugin-react` (`^6.1.1`), `esbuild` (`^0.28.0`) | Kiểm tra kiểu tĩnh (`tsc --noEmit`), dev server và đóng gói bundle |
| **Styling & Motion** | `tailwindcss` (`^4.3.3`), `@tailwindcss/vite` (`^4.3.3`), `motion` (`^12.23.24`), `lucide-react` (`^0.546.0`) | Hiện thực Design System *Solar Velocity* và chuyển động tôn trọng `prefers-reduced-motion` |
| **State & Validation** | `zustand` (`^5.1.0`), `zod` (`^4.6.7`) | Lưu trữ trạng thái reactive phía client và ràng buộc schema |
| **Không gian 3D & Biểu đồ** | `three` (`^0.187.0`), `recharts` (`^3.11.3`) | Mô hình 3D 5 khu vực & 8 máy Reformer; biểu đồ báo cáo & `spatialAnalytics.ts` dùng chung cho 3D/2D |
| **Kiểm thử & Chất lượng mã** | `vitest` (`^5.1.2`), `eslint` (`^10.17.0`), Chrome CDP (`verify-browser.mjs`) | **9 bộ test Vitest (`87 tests` gồm `REG-01..40`, `P4`, `P5`, `R6-B01..B08`)**, ESLint React Hooks và kiểm chứng trình duyệt đa kích thước `320..2560px` (`45` assertions) |

*(Ghi chú kỹ thuật: `package.json` có khai báo `@google/genai` và `express` từ mẫu cấu hình dự án ban đầu, tuy nhiên ứng dụng frontend hiện tại chạy hoàn toàn độc lập phía client qua Vite).*

---

## 11. Hệ thống thiết kế Solar Velocity & Không gian 3D/2D

Thiết kế giao diện được quy chuẩn trong [`docs/DESIGN_SYSTEM.md`](./docs/DESIGN_SYSTEM.md) và [`src/index.css`](./src/index.css):

- **Tỷ lệ màu sắc Solar Velocity:** Nền sáng chủ đạo (`#FFFFFF` / `#F7F8FA` ~68%), cấu trúc xám trung tính (`#F0F1F3` / `#E2E4E8` ~17%), điểm nhấn hành động Solar Yellow (`#FFD43B`, hover `#F5B700`, nền dịu `#FFF7D6` ~8%), chữ và viền Graphite/Carbon (`#17181C`, `#686D76` ~6%). Tuyệt đối không đặt chữ trắng trên nền vàng `#FFD43B` để đảm bảo độ tương phản cao.
- **Typography:** `Manrope` cho tiêu đề hiển thị, `Be Vietnam Pro` tối ưu dấu tiếng Việt cho nội dung, và `JetBrains Mono` (`.font-mono-tabular` với `tabular-nums`) cho bảng số liệu, mã máy (`REF-08`), sức chứa (`6/7`), mã hội viên (`KNTQ-0001`) và tiền tệ VND.
- **Spatial Facility Twin (`src/widgets/facility-viewer/`):**
  - `ThreeFacilityScene.tsx`: Dựng hình 3D bằng Three.js cho 5 khu vực (~850 m²) cùng 8 máy Pilates Reformer riêng biệt; máy `UNDER_MAINTENANCE` đổi sang màu cảnh báo `#D97706` theo thời gian thực khi quản lý cập nhật trạng thái; không dùng `backdrop-blur` đè lên canvas WebGL và có phát hiện fallback khi WebGL không khả dụng.
  - `FloorPlan2D.tsx`: Mặt bằng SVG 2D đồng bộ hai chiều với cảnh 3D và trạng thái chiếm chỗ hiện tại.
- **Tactile Web Audio (`src/shared/audio/soundEngine.ts`):** Tổng hợp âm thanh phản hồi (`ui.tap`, `booking.confirmed`, `scanner.valid`, `scanner.invalid`, `action.error`) có bật/tắt và chỉnh âm lượng lưu trong `localStorage`.

---

## 12. Hình ảnh giao diện thực tế & Tài nguyên trực quan

Toàn bộ ảnh chụp màn hình bên dưới được chụp trực tiếp từ ứng dụng đang chạy (`http://localhost:3000/`) trên trình duyệt Chrome ở trạng thái seed chuẩn (`docs/screenshots/`):

### 12.1. Website Công khai, Không gian 3D/2D & Đăng nhập

| Trang chủ Public (`/`) | Bộ môn Pilates Reformer (`/disciplines/pilates-reformer`) |
| :---: | :---: |
| ![Landing Page](./docs/screenshots/01-landing-page.png) | ![Pilates Reformer Detail](./docs/screenshots/02-discipline-pilates-reformer.png) |
| **Không gian 3D Digital Twin (`/facility`)** | **Mặt bằng Kiến trúc 2D (`/facility`)** |
| ![Spatial Facility 3D](./docs/screenshots/05-spatial-facility-3d.png) | ![Spatial Facility 2D](./docs/screenshots/06-spatial-facility-2d.png) |

### 12.2. Cổng Hội viên, Vận hành & Mobile Responsive (`390px`)

| Tổng quan Hội viên (`/member`) | Đặt lớp Pilates 6/7 máy (`/member/classes/ses_pilates_demo04`) |
| :---: | :---: |
| ![Member Home](./docs/screenshots/08-member-home.png) | ![Member Pilates Booking](./docs/screenshots/09-member-booking-pilates.png) |
| **Sổ cái Entitlement Ledger (`/member/memberships/:id`)** | **Trung tâm Điều hành Quản lý (`/management`)** |
| ![Membership Ledger](./docs/screenshots/10-membership-ledger.png) | ![Management Dashboard](./docs/screenshots/11-management-dashboard.png) |
| **Điểm danh HLV (`/trainer/classes/ses_pilates_demo13`)** | **Quản lý Hoàn tiền Kế toán (`/finance/refunds`)** |
| ![Trainer Attendance](./docs/screenshots/15-trainer-attendance.png) | ![Finance Refunds](./docs/screenshots/16-finance-refunds.png) |

<details>
<summary>Xem thêm ảnh chụp Lịch công khai, Bảng giá, Đăng nhập, Lễ tân, Quản lý, Admin & Mobile (390px)</summary>

| Lịch lớp công khai (`/timetable`) | Bảng giá 8 gói (`/membership-plans`) | Đăng nhập & Quick Switcher (`/login`) |
| :---: | :---: | :---: |
| ![Public Timetable](./docs/screenshots/03-public-timetable.png) | ![Membership Pricing](./docs/screenshots/04-membership-pricing.png) | ![Login](./docs/screenshots/07-login.png) |
| **Danh bạ 600 Hội viên (`/management/members`)** | **Lịch trình đa tài nguyên (`/management/schedule`)** | **Quét QR Lễ tân (`/reception/check-in`)** |
| ![Management Members](./docs/screenshots/12-management-members.png) | ![Management Schedule](./docs/screenshots/13-management-schedule.png) | ![Reception Check-In](./docs/screenshots/14-reception-checkin.png) |
| **Admin DemoClock & 24 Kịch bản (`/admin`)** | **Mobile Member Portal (`390x844`)** | **Logo KINETIQ gốc** |
| ![Admin Demo Runner](./docs/screenshots/17-admin-demo-runner.png) | ![Mobile Member 390px](./docs/screenshots/18-mobile-member-390px.png) | ![Logo KINETIQ](./public/assets/aistudio/logo_bbff2cd9.png) |

</details>

### 12.3. Kiểm chứng Giai đoạn 3: Adaptive Display Scale (`1366..1920px`), Reschedule, PT & Spatial 2.0

Bộ **20 ảnh chụp Phase 3** (`docs/screenshots/phase-3/`, danh mục chi tiết tại [`docs/screenshots/phase-3/INDEX.md`](./docs/screenshots/phase-3/INDEX.md)) xác minh trực quan ở mức thu phóng trình duyệt tự nhiên `100%`:

| Dashboard 1920x1080 (Fluid Workspace) | Member 1-1 PT Calculated Slot Picker | Reception Check-In & Zone Access |
| :---: | :---: | :---: |
| ![Management 1920px](./docs/screenshots/phase-3/13-management-dashboard-1920.png) | ![Member PT Slots](./docs/screenshots/phase-3/07-member-pt-slots-1440.png) | ![Reception Zone Control](./docs/screenshots/phase-3/08-reception-checkin-zones-1440.png) |

---

## 13. Cấu trúc dự án

```text
KINETIQ---Multi-Sport-Management-System/
├── docs/                                # Tài liệu phân tích, thiết kế, kiểm toán, handoff & screenshots
│   ├── architecture/
│   │   └── FRONTEND_TO_BACKEND_HANDOFF.md # Đặc tả bàn giao sang 6 Backend Microservices
│   ├── audit/
│   │   ├── BUSINESS_INTEGRITY_AUDIT.md  # Nhật ký audit & khắc phục lỗi P0/P1
│   │   ├── CONTINUATION_CHECKPOINT.md   # Trạng thái hoàn thành các giai đoạn
│   │   ├── DISPLAY_SCALE_RESPONSIVE_AUDIT.md # Kiểm chứng hiển thị 100% zoom 320..3840px
│   │   ├── FRONTEND_RELEASE_REPORT.md   # Báo cáo kiểm chứng build & các cổng chất lượng
│   │   ├── MOTION_SOUND_VERIFICATION.md # Motion 2.0 & Web Audio Sound 2.0 opt-in
│   │   ├── PHASE_3_AUDIT_REMEDIATION.md # Đối chiếu toàn bộ AUD-01..AUD-35 & AUD-39
│   │   ├── PHASE_3_DEVELOPMENT_REPORT.md # Tổng kết kỹ thuật Giai đoạn 3
│   │   ├── PHASE_3_REQUIREMENT_TRACEABILITY.md # Ma trận truy xuất Phase 3
│   │   ├── ROUTE_INVENTORY.md           # Kiểm kê chi tiết toàn bộ routes theo vai trò
│   │   └── SPATIAL_EXPERIENCE_AUDIT.md  # Đồng bộ 3D Three.js & 2D SVG
│   ├── screenshots/
│   │   ├── phase-3/                     # 20 ảnh xác minh Phase 3 + INDEX.md
│   │   └── *.png                        # 18 ảnh baseline thực tế từ Chrome
│   ├── API_CONTRACTS.md                 # Mapping 1-1 Gateway -> REST endpoints & mã lỗi
│   ├── ARCHITECTURE.md                  # Sơ đồ Microservices, Class, Sequence, State & ER
│   ├── BUSINESS_RULES.md                # 20 bất biến nghiệp vụ (BR-01..BR-20)
│   ├── DEMO_GUIDE.md                    # Hướng dẫn trình diễn DEMO-01..DEMO-24
│   ├── DESIGN_SYSTEM.md                 # Quy chuẩn Solar Velocity, Scale, 3D/2D & âm thanh
│   ├── KNOWN_LIMITATIONS.md             # Giới hạn mô phỏng và ranh giới học thuật
│   ├── PRODUCT_IMPROVEMENT_BACKLOG.md   # Backlog cải tiến mở chờ Owner UAT
│   ├── PROJECT_SCOPE.md                 # Bối cảnh, tác nhân, phạm vi trong/ngoài đồ án
│   ├── TEST_REPORT.md                   # Báo cáo kiểm thử & Ma trận truy xuất yêu cầu (RTM)
│   ├── UAT_CHECKLIST.md                 # Danh mục Owner UAT (giữ NOT TESTED)
│   └── UAT_GUIDE.md                     # Hướng dẫn thao tác Owner UAT
├── scripts/
│   └── verify-browser.mjs               # Kịch bản kiểm chứng Chrome CDP đa kích thước
├── public/
│   ├── assets/aistudio/logo_bbff2cd9.png # Logo KINETIQ gốc
│   └── favicon.svg                      # Biểu tượng KINETIQ SVG
├── src/
│   ├── app/
│   │   ├── layouts/                     # PublicLayout, MemberLayout, WorkspaceLayout
│   │   └── router/                      # AppRouter.tsx & RouteGuards.tsx (7 cổng RBAC)
│   ├── assets/images/                   # 6 ảnh studio/bộ môn phục vụ ứng dụng
│   ├── domains/                         # Luật nghiệp vụ thuần TypeScript theo Bounded Context
│   │   ├── bookings/specifications.ts   # Đánh giá điều kiện đặt chỗ, tầm nhìn theo hạng (7/10/14/21d) & AccessWindowRule
│   │   ├── entitlements/ledger.ts       # CreditBucket invariants & append-only ledger
│   │   ├── identity/rbac.ts             # Ma trận capability & kiểm soát phạm vi dữ liệu
│   │   ├── membership/tierDomain.ts     # Hệ thống 4 hạng thẻ (CORE, PRO, ELITE, APEX), thẻ định danh, ưu đãi & Guest Pass
│   │   ├── reporting/                   # analytics.ts & spatialAnalytics.ts
│   │   ├── scheduling/conflicts.ts      # Buffer vệ sinh, trùng HLV, ca làm & sức chứa theo máy
│   │   └── shared/                      # errors.ts, time.ts (ICT +07:00), types.ts
│   ├── features/
│   │   ├── checkout/CheckoutGatewayPanel.tsx # Cổng thanh toán 3 bước & attempt idempotency ổn định
│   │   └── trial-registration/TrialForm.tsx  # Biểu mẫu đăng ký tập thử -> Lead CRM
│   ├── mocks/
│   │   ├── fixtures/seedData.ts         # Khởi tạo tất định 600 hội viên, 373 buổi, 28 thiết bị, 1,120 booking
│   │   ├── handlers/serviceGateway.ts   # KinetiqServiceGateway thực thi toàn bộ command
│   │   ├── persistence/storage.ts       # IndexedDB + localStorage fallback + backup recovery
│   │   └── scenarios/scenarios.ts       # 24 kịch bản kiểm chứng (DEMO-01..DEMO-24)
│   ├── pages/                           # Các màn hình theo 7 vai trò
│   ├── shared/                          # Zustand clientStore, i18n (VI/EN), Sound 2.0, Motion 2.0, UI primitives
│   ├── tests/                           # 10 bộ test Vitest (100 tests)
│   │   ├── attendance-access.test.ts
│   │   ├── booking-waitlist.test.ts
│   │   ├── domain.test.ts
│   │   ├── entitlement-ledger.test.ts
│   │   ├── finance-rbac-persistence.test.ts
│   │   ├── phase3-audit-regressions.test.ts # REG-01..REG-40 cho AUD-01..AUD-35 & AUD-39
│   │   ├── phase4-business-and-ui.test.ts
│   │   ├── phase5-excellence.test.ts
│   │   ├── phase6-renaissance.test.ts   # R6-B01..R6-B08 & Canonical Spatial Parity
│   │   └── phase7-prestige-membership.test.ts # P7-M01..M28, 3D Metal Card Geometry & Draw-Call Batching
│   ├── widgets/
│   │   ├── facility-viewer/             # Canonical 3D Architectural Dollhouse (66 draw calls, 23.7k tris) & 2D SVG CAD
│   │   └── membership-card/             # 3D Extruded Metal Cards, Coverflow & 360° Card Studio (Three.js/PBR/GLSL)
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── eslint.config.js                     # Cấu hình ESLint flat config (React Hooks + TypeScript)
├── index.html
├── metadata.json
├── package-lock.json                    # Lockfile npm đã giải quyết đồng bộ cây phụ thuộc
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 14. Hướng dẫn cài đặt và chạy cục bộ

### Yêu cầu môi trường

- **Node.js** `>= 22.12.0` (khuyến nghị Node 22 LTS hoặc mới hơn) và **npm** `>= 10.0.0` (đã khai báo trong `engines` của [`package.json`](./package.json)).
- Trình duyệt hiện đại (Chrome / Edge) có hỗ trợ WebGL cho màn hình không gian 3D (`/facility`, `/management/facility`).

### Cài đặt và khởi chạy

```bash
# 1. Clone repository
git clone https://github.com/Shuuma4869/KINETIQ---Multi-Sport-Management-System.git
cd KINETIQ---Multi-Sport-Management-System

# 2. Cài đặt phụ thuộc chuẩn theo package-lock.json
npm install
```

Khởi động máy chủ phát triển tại cổng `3000` (theo script `dev` trong [`package.json`](./package.json)):

```bash
npm run dev
```

Truy cập `http://localhost:3000` trên trình duyệt. Để đóng gói và xem trước bản production cục bộ tại cổng `4173`:

```bash
npm run build
npm run preview
```

### Toàn bộ scripts khai báo trong `package.json`

| Lệnh | Script thực tế | Mục đích |
| :--- | :--- | :--- |
| `npm run dev` | `vite --port=3000 --host=0.0.0.0` | Chạy dev server tại cổng `3000` |
| `npm run build` | `vite build` | Đóng gói bản build tĩnh vào thư mục `dist/` |
| `npm run preview` | `vite preview --port=4173 --host=0.0.0.0` | Xem trước bản build production tại cổng `4173` |
| `npm run typecheck` | `tsc --noEmit` | Kiểm tra kiểu TypeScript tĩnh |
| `npm run lint` | `eslint src` | Kiểm tra quy tắc React Hooks & TypeScript bằng ESLint (`eslint.config.js`) |
| `npm run test` | `vitest run` | Chạy toàn bộ 10 bộ test tự động Vitest (`100 tests`) |
| `npm run test:browser` | `node scripts/verify-browser.mjs` | Kiểm chứng Chrome CDP E2E (`57 assertions`), đa kích thước (`320..2560px`) & chụp `49` ảnh Phase 7 |
| `npm run clean` | `node -e "for (const p of ['dist', 'server.js']) require('fs').rmSync(p, { recursive: true, force: true })"` | Xóa thư mục `dist` và `server.js` đa nền tảng |

---

## 15. Tài khoản Demo

Mật khẩu chung cho toàn bộ tài khoản demo trong [`seedData.ts`](./src/mocks/fixtures/seedData.ts): **`KinetiqDemo#2026`**.  
Tại màn hình `/login`, bạn có thể nhập thông tin bên dưới hoặc dùng ngăn **Quick Demo Account Switcher** để chuyển vai trò nhanh:

| Vai trò | Email | Mật khẩu | Phạm vi cổng truy cập | Ngữ cảnh dữ liệu khởi tạo |
| :--- | :--- | :--- | :--- | :--- |
| **Member** | `member@kinetiq.demo` | `KinetiqDemo#2026` | `/member/*` | Hoàng Gia Linh (`mem_001`) sở hữu gói *All Access* & *Pilates Reformer 8* |
| **Receptionist** | `reception@kinetiq.demo` | `KinetiqDemo#2026` | `/reception/*` | Trần Thảo Vy (`stf_02`) — quầy lễ tân, quét QR, CRM Lead, Counter POS |
| **Trainer 1** | `trainer@kinetiq.demo` | `KinetiqDemo#2026` | `/trainer/*` | Lê Bảo Ngọc (`trn_01`) — phụ trách các lớp Pilates `08:00` và `18:00` |
| **Trainer 2** | `trainer2@kinetiq.demo` | `KinetiqDemo#2026` | `/trainer/*` | Phạm Quốc Hưng (`trn_02`) — Gym & lịch hẹn PT 1-1 |
| **Accountant** | `finance@kinetiq.demo` | `KinetiqDemo#2026` | `/finance/*` | Đặng Thu Hà (`stf_03`) — hóa đơn, sổ thu tiền, hoàn tiền & xuất CSV |
| **Manager** | `manager@kinetiq.demo` | `KinetiqDemo#2026` | `/management/*` | Nguyễn Minh Khoa (`stf_01`) — điều phối toàn trung tâm |
| **System Admin** | `admin@kinetiq.demo` | `KinetiqDemo#2026` | `/admin/*` | Vũ Đức Anh (`stf_04`) — `DemoClock`, 24 kịch bản kiểm chứng, RBAC & reset seed |

---

## 16. Kịch bản trình diễn (24 Scenarios: DEMO-01..DEMO-24)

Hệ thống tích hợp sẵn **24 kịch bản trình diễn có thể thực thi trực tiếp** tại `/admin` (hoặc thao tác thủ công lần lượt theo vai trò), chi tiết xem tại [`docs/DEMO_GUIDE.md`](./docs/DEMO_GUIDE.md):

| Nhóm kịch bản | Mã kịch bản | Nội dung kiểm chứng nổi bật |
| :--- | :--- | :--- |
| **1. Tuyển sinh & Thanh toán** | `DEMO-01` .. `DEMO-03` | Khách đăng ký học thử (`/trial`) → Lễ tân chuyển đổi Lead có chặn trùng SĐT/Email (`DUPLICATE_CONTACT`) → Thanh toán 3 bước phát hành gói & ledger `ISSUE` |
| **2. Sức chứa máy, Waitlist & Cutoff** | `DEMO-04` .. `DEMO-08` | Lớp Pilates chỉ mở `7/8` máy do `REF-08` bảo trì → Đặt máy cuối `#7/7` → Tham gia waitlist với `0` credit bị giữ → Hủy sớm `>4h` hoàn lượt & tạo offer 30 phút → Tiến `DemoClock +35m` làm offer hết hạn và tự đẩy người tiếp theo |
| **3. Chặn vi phạm, Xung đột lịch & Bảo trì** | `DEMO-09` .. `DEMO-11` | Chặn hội viên hết hạn (`MEMBERSHIP_EXPIRED`) → Chặn gán trùng giờ HLV (`TRAINER_UNAVAILABLE`) → Đánh dấu `REF-01` bảo trì sinh `MaintenanceWorkOrder` + `MaintenanceImpactCase` trên 3D/2D |
| **4. Check-in, Điểm danh, Fail Payment & Phiên bản gói** | `DEMO-12` .. `DEMO-16` | Quét QR `QR-KNTQ-0001` vào cửa trừ `0` lượt lớp & chặn quét trùng (`DUPLICATE_CHECK_IN`) → Điểm danh `PRESENT` (`CONSUME`) / `NO_SHOW` (`FORFEIT`) → Thanh toán lỗi không cấp lượt → Nâng cấp gói `v2` bảo toàn gói `v1` của khách cũ |
| **5. RBAC, Vòng đời gói, PT, Tài chính & Khôi phục** | `DEMO-17` .. `DEMO-24` | Chặn HLV 1 điểm danh lớp HLV 6 (`PERMISSION_DENIED`) → Báo cáo doanh thu & CSV → Bảo lưu / mở lại gói kéo dài hạn → Đặt PT 1-1 → Hoàn tiền giới hạn cap & cập nhật doanh thu ròng → Hoàn tất bảo trì `REF-08` mở lại `8/8` máy → Hủy lớp từ trung tâm hoàn 100% lượt |

> **Mẹo trình diễn:** Trước khi bắt đầu buổi bảo vệ, đăng nhập `admin@kinetiq.demo`, vào `/admin` và nhấn **Reset Demo Data** để khôi phục dữ liệu về trạng thái chuẩn ban đầu.

---

## 17. Kiểm thử tự động & Kết quả xác minh thực tế

### Hướng dẫn chạy kiểm thử

```bash
# Kiểm tra kiểu tĩnh TypeScript
npm run typecheck

# Kiểm tra lint bằng ESLint
npm run lint

# Chạy toàn bộ 11 bộ kiểm thử Vitest (104 tests gồm REG-01..40, P4, P5, R6-B01..B08, P7-M01..G30, R7-01..11 & DEMO-01..24)
npm run test

# Kiểm tra đóng gói production
npm run build

# Kiểm chứng trình duyệt Chrome CDP (60 assertions · Blender GLTF hydration · 320..2560px + 125% zoom · 54 ảnh Phase 8)
npm run test:browser
```

### Kết quả kiểm chứng quan sát được trực tiếp

Kiểm chứng được thực hiện trên nhánh `nguyen-trong-tuan/frontend-demo` (sau baseline `d9a92d0`, môi trường Windows, npm `11.11.0`, `package-lock.json` đồng bộ chuẩn):

| Hạng mục kiểm tra | Lệnh / Công cụ thực thi | Kết quả quan sát thực tế | Chi tiết ghi nhận |
| :--- | :--- | :---: | :--- |
| **Dependency Install** | `npm install` | **PASS (exit 0)** | Cài đặt chuẩn không cần `--legacy-peer-deps`; giữ `typescript@^5.9.3` tương thích `typescript-eslint@8.76.0` |
| **TypeScript Static Check** | `npm run typecheck` | **PASS (0 errors)** | Toàn bộ mã nguồn, `src/application/`, `allocation.ts`, 3D Card Studio và 11 bộ test biên dịch sạch |
| **ESLint Quality Gate** | `npm run lint` (`eslint src`) | **PASS (0 errors, 0 warnings)** | Flat config với `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks` |
| **Vitest Automated Suite** | `npm run test` | **PASS (11/11 files · 104/104 tests, ~10.3s)** | Gồm 5 bộ nền (`34`), `phase3` (`34`), `phase4` (`6`), `phase5` (`7`), `phase6` (`6`), `phase7` (`13`), và `phase8-integrity-and-prestige.test.ts` (`4` suites phủ `R7-01..R7-11`) |
| **Vite Production Build** | `npm run build` | **PASS (835ms)** | Đóng gói `2,849` modules ra `dist/` (tách riêng `CardStudio360`, `ThreeFacilityScene`, `three-vendor`, `charts-vendor`, `motion-vendor`) |
| **Blender 5.3.0 & Browser CDP** | `D:\Blender\blender.exe` + `npm run test:browser` | **PASS (60 assertions · 54 PNGs + 3 Cycles)** | `0` console/page/network errors; Blender export `7` tệp `.glb` + `GLTFLoader` hydration (`gltfHydrated=true`, `82,534` triangles); Coverflow đồng bộ Card Studio 360°; reload IndexedDB |

> Workflow GitHub Actions đã được cấu hình tại [`.github/workflows/frontend-verify.yml`](./.github/workflows/frontend-verify.yml) để chạy `npm ci`, `typecheck`, `lint`, `test` và `build` khi push lên nhánh `nguyen-trong-tuan/frontend-demo`.

---

## 18. Tài liệu kỹ thuật đi kèm

| Tài liệu | Nội dung trọng tâm |
| :--- | :--- |
| [`docs/PROJECT_SCOPE.md`](./docs/PROJECT_SCOPE.md) | Bối cảnh đề tài, 7 vai trò RBAC, 4 Bounded Contexts và ranh giới ngoài phạm vi |
| [`docs/BUSINESS_RULES.md`](./docs/BUSINESS_RULES.md) | Đặc tả chi tiết 20 bất biến nghiệp vụ (`BR-01..BR-20`) |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Kiến trúc Microservices mục tiêu, sơ đồ Class, Sequence, State Machine & ER |
| [`docs/API_CONTRACTS.md`](./docs/API_CONTRACTS.md) | Bảng ánh xạ phương thức `KinetiqServiceGateway` sang REST endpoints & mã lỗi |
| [`docs/DESIGN_SYSTEM.md`](./docs/DESIGN_SYSTEM.md) | Hệ thống màu sắc Solar Velocity, Typography, không gian 3D/2D & Web Audio |
| [`docs/DEMO_GUIDE.md`](./docs/DEMO_GUIDE.md) | Hướng dẫn thao tác chi tiết 24 kịch bản `DEMO-01..DEMO-24` |
| [`docs/TEST_REPORT.md`](./docs/TEST_REPORT.md) | Ma trận truy xuất yêu cầu (RTM) & chi tiết 18 test case nền |
| [`docs/KNOWN_LIMITATIONS.md`](./docs/KNOWN_LIMITATIONS.md) | Minh bạch các giới hạn mô phỏng trên trình duyệt và phần chưa triển khai |
| [`docs/UAT_GUIDE.md`](./docs/UAT_GUIDE.md) | Hướng dẫn kiểm thử thủ công chi tiết từng phân hệ dành cho Chủ dự án (`UAT-PUB`, `UAT-MEM`, `UAT-MGT`, `UAT-REC`, `UAT-TRN`, `UAT-FIN`, `UAT-ADM`, `UAT-E2E`) |
| [`docs/UAT_CHECKLIST.md`](./docs/UAT_CHECKLIST.md) | Danh mục đánh dấu kiểm thử thủ công (giữ `NOT TESTED` chờ chủ dự án nghiệm thu) |
| [`docs/PRODUCT_IMPROVEMENT_BACKLOG.md`](./docs/PRODUCT_IMPROVEMENT_BACKLOG.md) | Backlog cải tiến mở (nghiệp vụ, giao diện, hiệu năng, lộ trình nâng cấp tiếp theo) |
| [`docs/audit/FRONTEND_UAT_READINESS.md`](./docs/audit/FRONTEND_UAT_READINESS.md) | Báo cáo kiểm chứng độc lập 11 cổng chất lượng (`GATE-01..11`) & ma trận `DEMO-01..24` |
| [`docs/audit/ROUTE_INVENTORY.md`](./docs/audit/ROUTE_INVENTORY.md) | Kiểm kê chi tiết toàn bộ routes theo 7 vai trò và trạng thái xác minh |
| [`docs/audit/BUSINESS_INTEGRITY_AUDIT.md`](./docs/audit/BUSINESS_INTEGRITY_AUDIT.md) | Nhật ký audit nghiệp vụ và chi tiết khắc phục lỗi P0/P1 |
| [`docs/audit/FRONTEND_RELEASE_REPORT.md`](./docs/audit/FRONTEND_RELEASE_REPORT.md) | Báo cáo kiểm chứng kỹ thuật giai đoạn khôi phục build & sửa lỗi domain |
| [`docs/audit/PHASE_3_AUDIT_REMEDIATION.md`](./docs/audit/PHASE_3_AUDIT_REMEDIATION.md) | Bảng khắc phục đầy đủ 35 phát hiện kiểm toán `AUD-01..AUD-35` & `AUD-39` |
| [`docs/audit/PHASE_3_DEVELOPMENT_REPORT.md`](./docs/audit/PHASE_3_DEVELOPMENT_REPORT.md) | Tổng kết kỹ thuật Phase 3 (*Active Frontend Development — Owner UAT Pending*) |
| [`docs/audit/PHASE_3_REQUIREMENT_TRACEABILITY.md`](./docs/audit/PHASE_3_REQUIREMENT_TRACEABILITY.md) | Ma trận truy xuất nghiệp vụ, UI, Display Scale & QA Giai đoạn 3 |
| [`docs/audit/DISPLAY_SCALE_RESPONSIVE_AUDIT.md`](./docs/audit/DISPLAY_SCALE_RESPONSIVE_AUDIT.md) | Kiểm chứng bố cục fluid `100%` zoom và 13 kích thước `320..3840px` |
| [`docs/audit/MOTION_SOUND_VERIFICATION.md`](./docs/audit/MOTION_SOUND_VERIFICATION.md) | Motion 2.0 (`prefersReducedMotion`) & Sound 2.0 opt-in Web Audio |
| [`docs/audit/SPATIAL_EXPERIENCE_AUDIT.md`](./docs/audit/SPATIAL_EXPERIENCE_AUDIT.md) | Đồng bộ dữ liệu thực 3D/2D qua `spatialAnalytics.ts` |
| [`docs/audit/PHASE_5_BUSINESS_INTEGRITY_REPORT.md`](./docs/audit/PHASE_5_BUSINESS_INTEGRITY_REPORT.md) | Báo cáo xử lý toàn diện `P5-01..P5-07` & bảo toàn sổ cái |
| [`docs/audit/PHASE_5_PRODUCT_QUALITY_REPORT.md`](./docs/audit/PHASE_5_PRODUCT_QUALITY_REPORT.md) | Kiến trúc `src/application/`, `SelectField`, Spatial 4.0 & build chunking |
| [`docs/audit/PHASE_5_ACCEPTANCE_GATES.md`](./docs/audit/PHASE_5_ACCEPTANCE_GATES.md) | Đánh giá 25 Acceptance Gates (`PASS` / `PARTIAL` / `PENDING OWNER UAT`) |
| [`docs/audit/PHASE_6_ACCEPTANCE_GATES.md`](./docs/audit/PHASE_6_ACCEPTANCE_GATES.md) | Bảng đánh giá cổng nghiệm thu Phase 6 & phạm vi kiểm chứng |
| [`docs/audit/PHASE_6_TEST_AND_QUALITY_REPORT.md`](./docs/audit/PHASE_6_TEST_AND_QUALITY_REPORT.md) | Kết quả thực tế `87` Vitest tests, `45` CDP assertions & không gian PBR/GLSL |
| [`docs/spatial/SPATIAL_ARCHITECTURE_AND_PIPELINE.md`](./docs/spatial/SPATIAL_ARCHITECTURE_AND_PIPELINE.md) | Kiến trúc không gian chuẩn `CanonicalSpatialFacility`, gộp lưới `66` draw calls & quy trình PBR/2D CAD |
| [`docs/membership/MEMBERSHIP_IDENTITY_AND_3D_CARDS.md`](./docs/membership/MEMBERSHIP_IDENTITY_AND_3D_CARDS.md) | Phân hệ 4 Hạng thẻ (`CORE → PRO → ELITE → APEX`), Đặc quyền, Guest Pass, Coverflow & 360° 3D Metal Card Studio |
| [`docs/audit/PHASE_7_ACCEPTANCE_GATES.md`](./docs/audit/PHASE_7_ACCEPTANCE_GATES.md) | Ma trận đối chiếu đầy đủ 1-1 cả 64 cổng nghiệm thu Phase 7 (`Gate 01..Gate 64`) |
| [`docs/audit/PHASE_7_TEST_REPORT.md`](./docs/audit/PHASE_7_TEST_REPORT.md) | Báo cáo kiểm thử Phase 7 (`100/100` Vitest, `57/57` CDP E2E, WebGL telemetry & Visual QA) |
| [`docs/audit/CONTINUATION_CHECKPOINT.md`](./docs/audit/CONTINUATION_CHECKPOINT.md) | Điểm khôi phục ngữ cảnh phát triển & trạng thái Owner UAT |
| [`docs/architecture/FRONTEND_TO_BACKEND_HANDOFF.md`](./docs/architecture/FRONTEND_TO_BACKEND_HANDOFF.md) | Đặc tả bàn giao kỹ thuật từ Frontend sang 6 Backend Microservices |

---

## 19. Lộ trình phát triển & Giới hạn đã biết

### Lộ trình phát triển

| Giai đoạn | Mục tiêu chính | Trạng thái |
| :--- | :--- | :--- |
| **Giai đoạn 1 — Frontend & Domain Core** | Hoàn thiện website, 7 cổng vai trò, 20 bất biến nghiệp vụ, 3D/2D facility twin & 24 kịch bản demo | **Đã thực hiện** |
| **Giai đoạn 2 — Chuẩn hóa Build, Kiểm chứng Độc lập & Chuẩn bị Owner UAT** | Sửa lockfile `npm`, vá lỗi toàn vẹn P0/P1, tối ưu lazy chunking (`695 kB`), mở rộng 5 bộ test (34 tests), kiểm chứng Chrome E2E & lập bộ tài liệu UAT mở | **Đang hoạt động (Ready for Owner UAT)** |
| **Giai đoạn 3 — Cải thiện nghiệp vụ sâu, Display Scale & Chuẩn bị Owner UAT** | Khắc phục 35 phát hiện `AUD-01..35` (`REG-01..40`), hoàn thiện UI đổi lịch/slot PT/ZoneAccess/Snapshot, Adaptive Scale `320..3840px`, ESLint & 20 ảnh Phase 3 | **Đã hoàn thành (`9c5917a`)** |
| **Giai đoạn 5 — Toàn vẹn nghiệp vụ, Kiến trúc & Không gian 4.0** | Mô-đun hóa `src/application/`, vá `P5-01..P5-07`, `TrialAppointment` có tài nguyên, thống nhất `SelectField`, Spatial 3D incremental & `81` Vitest + `41` CDP assertions | **Hoàn tất nền Phase 5** |
| **Giai đoạn 6 — Phục hưng Kiến trúc 3D/2D & Tinh hoa Sản phẩm** | Tách `R6-B01..R6-B08`, `CanonicalSpatialFacility`, vật liệu PBR thủ tục & model đa thành phần, GLSL chuyển lớp mượt, đồng bộ 2D CAD, tối ưu FilterBar/320px & `87` Vitest + `45` CDP assertions | **Đã hoàn thành (`cc7c1ee`)** |
| **Giai đoạn 7 — Đẳng cấp Kiến trúc 3D, Định danh Hạng Thẻ Kim loại 3D & Toàn thiện Chất lượng** | Gộp lưới kiến trúc 3D (`587 → 66` draw calls, `23.7k` triangles, normal maps & contact AO), xây dựng hệ thống 4 Hạng thẻ (`CORE..APEX`), Coverflow & Card Studio 360° dập nổi 3D + GLSL, tích hợp ưu đãi/Guest Pass đa vai trò, GitHub Actions CI & `100` Vitest + `57` CDP assertions | **Đang hoạt động (`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`)** |
| **Giai đoạn 4 — Backend Microservices, DB & Event Bus** | Tách 6 service backend (`PostgreSQL per service`, JWT RBAC, Transactional Outbox + RabbitMQ/Kafka, Saga) theo [`FRONTEND_TO_BACKEND_HANDOFF.md`](./docs/architecture/FRONTEND_TO_BACKEND_HANDOFF.md) | **Dự kiến (Chưa triển khai)** |

### Giới hạn đã biết

- **Một trình duyệt cục bộ:** Dữ liệu không đồng bộ real-time giữa hai trình duyệt hoặc hai thiết bị khác nhau.
- **Không có giao dịch phân tán thực tế:** Cơ chế clone state trên client mô phỏng tính nguyên tử nghiệp vụ, chưa kiểm chứng race condition đa luồng trên cơ sở dữ liệu thật.
- **Xác thực & Thanh toán giả lập:** Không dùng mật khẩu băm trên server, không có JWT ký số, không phát sinh giao dịch ngân hàng hay tin nhắn Email/SMS thật.
- **Quét QR mô phỏng:** Nhập chuỗi mã (`QR-KNTQ-XXXX`) hoặc chọn nhanh trên giao diện thay vì đọc camera WebRTC hay đầu đọc phần cứng.

---

## 20. Thông tin tác giả & Phát triển

- **Tác giả & Phát triển (Project Author & Developer):** **Nguyen Trong Tuan** (Nguyễn Trọng Tuấn)
- **GitHub:** [https://github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Định hướng đề tài:** Phân tích, thiết kế và phát triển phần mềm quản lý trung tâm thể thao đa bộ môn trên nền tảng Web sử dụng kiến trúc Microservices
- **Phạm vi đóng góp hiện tại:** Kiến trúc Frontend-First (`Solar Velocity Edition`), mô hình miền & 20 bất biến nghiệp vụ (`BR-01..BR-20`), 7 cổng giao diện phân quyền, mô phỏng không gian 3D/2D, hệ thống kiểm thử tự động và tài liệu UAT.
