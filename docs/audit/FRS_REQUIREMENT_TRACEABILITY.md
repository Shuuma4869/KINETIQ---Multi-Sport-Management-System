# KINETIQ — Authoritative FRS Requirement Traceability & Change Register

- **Project:** KINETIQ — Multi-Sport Management System (`Solar Velocity Edition`)
- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Working Branch:** `nguyen-trong-tuan/frontend-demo`
- **Primary Source Document:** `N10-KINETIQ-FRS` (`Nhom10_FRS_KINETIQ.docx` — Group 10 PTTKPM N01: 285 Functional Requirements across 18 subsystems, `BR-01`..`BR-32`, Section `F` RBAC, Section `G` Lifecycles, Section `H` Metrics & `AC-01`..`AC-18`, Section `I.1` Decisions `DEC-01`..`DEC-08`)
- **Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`** *(Zero self-approved FRS or UAT claims)*

---

## 1. Authoritative Subsystem Traceability (`FR-1.1` .. `FR-18.16`)

| Subsystem | FRS ID Range & Count | Core Business Rules | Authoritative Code Modules | UI Surfaces / Routes | Verification Evidence | Compliance Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Public Website & Service Discovery** | `FR-1.1..1.14` (14) | `BR-03`, `BR-04` | `PublicPages.tsx`, `FacilitySpatialViewer.tsx`, `seedData.ts`, `governanceHandlers.ts` (`updateDisciplineCmd`, `updateServiceOfferingCmd`) | `/`, `/disciplines`, `/disciplines/:slug`, `/timetable`, `/trainers`, `/trainers/:id`, `/membership-plans`, `/facility`, `/trial`, `/about`, `/contact`, `/faq`, `/policies` | `P4-02`, `phase5-excellence.test.ts`, `verify-browser.mjs` | **Implemented (Frontend Demo)** · Draft/publish CMS flow for static FAQ (`FR-1.10`/`1.13`) noted as simulated via code catalog |
| **2. Accounts, Authentication & RBAC** | `FR-2.1..2.16` (16) | `BR-02`, `BR-03` | `rbac.ts`, `identityHandlers.ts` (`authenticateAccount`, `registerMemberAccountCmd`, `updateAccountRoleCmd`, `updateAccountStatusCmd`), `specifications.ts` | `/login`, `/register`, `/admin/staff`, Workspace Router | `P5-05`, `REG-05`, `R7-05` (`phase8-integrity-and-prestige.test.ts`), `finance-rbac-persistence.test.ts` | **Implemented & Hardened (`R7-05`)** · Demo auth & password reset explicitly local-only (`KNOWN_LIMITATIONS.md`) |
| **3. Leads & Trial Scheduling (CRM)** | `FR-3.1..3.16` (16) | `BR-03`, `BR-13`, `BR-15` | `identityHandlers.ts` (`submitTrialLeadCmd`, `scheduleTrialAppointmentCmd`, `rescheduleTrialAppointmentCmd`, `cancelTrialAppointmentCmd`, `markTrialAttendanceCmd`, `correctTrialAttendanceCmd`, `convertLeadToMemberCmd`), `allocation.ts` | `/trial`, `/reception/leads`, `/management/leads`, `/trainer/roster` | `domain.test.ts`, `P4-03`, `P5-02`, `P5-03`, `R6-B02`, `R6-B03` | **Implemented & Verified** |
| **4. Member Profiles & Standing** | `FR-4.1..4.14` (14) | `BR-02`, `BR-03` | `identityHandlers.ts`, `tierDomain.ts` (`evaluateMemberIdentity`), `specifications.ts` | `/member`, `/member/profile`, `/reception/members`, `/management/members` | `phase3-audit-regressions.test.ts`, `P7-M01..M12`, `R7-05` | **Implemented & Verified** |
| **5. Disciplines & Service Catalog** | `FR-5.1..5.12` (12) | `BR-04`, `BR-05`, `BR-14` | `governanceHandlers.ts`, `conflicts.ts`, `seedData.ts` | `/management/services`, `/disciplines`, `/member/classes` | `P4-02`, `domain.test.ts` | **Implemented & Verified** |
| **6. Membership Plans & Contract Lifecycle** | `FR-6.1..6.18` (18) | `BR-05..08`, `BR-25`, `BR-28` | `membershipHandlers.ts`, `tierDomain.ts`, `governanceHandlers.ts` (`advanceDemoClockCmd`) | `/plans`, `/checkout/:planId`, `/member/memberships`, `/reception/sales`, `/management/plans` | `REG-01..04`, `P7-M07..M11`, `R7-07..10` | **Implemented & Verified** |
| **7. Entitlements & Credit Ledger** | `FR-7.1..7.17` (17) | `BR-05..11`, `BR-24`, `BR-25` | `ledger.ts` (`reserve`, `release`, `consume`, `forfeit`, `expire`, `adjust`, `assertBucketInvariants`) | `/member/memberships`, `/member/ledger`, `/management/finance` | `entitlement-ledger.test.ts`, `REG-06`, `AC-12` (`R7-01`) | **Implemented & Invariant Proven** (`A+R+C+F+E = I+J`) |
| **8. Staff & Trainer Availability** | `FR-8.1..8.14` (14) | `BR-12`, `BR-21` | `conflicts.ts`, `schedulingHandlers.ts` | `/management/staff`, `/management/schedule`, `/trainer/schedule` | `REG-12..18`, `domain.test.ts` | **Implemented & Verified** |
| **9. Group Class Scheduling & Recurring Series** | `FR-9.1..9.17` (17) | `BR-12..15`, `BR-20`, `BR-24`, `BR-25` | `schedulingHandlers.ts`, `conflicts.ts`, `impact.ts`, `allocation.ts` | `/management/schedule`, `/timetable`, `/trainer/schedule` | `REG-11..15`, `P5-03`, `R6-B01`, `R7-01` | **Implemented & Verified** |
| **10. Class Bookings, Cancel & Reschedule** | `FR-10.1..10.17` (17) | `BR-02`, `BR-07`, `BR-09`, `BR-10`, `BR-13..20`, `BR-26` | `bookingHandlers.ts`, `specifications.ts`, `allocation.ts`, `idempotency.ts` | `/member/classes`, `/member/bookings`, `/reception/bookings` | `booking-waitlist.test.ts`, `REG-06..08`, `P5-04`, `R7-01`, `R7-05` | **Implemented & Verified** |
| **11. Waitlist & FIFO Offers** | `FR-11.1..11.14` (14) | `BR-13..15`, `BR-18..20`, `BR-25` | `bookingHandlers.ts` (`joinWaitlistCmd`, `acceptWaitlistOfferCmd`, `rejectWaitlistOfferCmd`, `evaluateWaitlistQueueInDraft`, `expireSingleOfferInDraft`), `allocation.ts` | `/member/waitlist`, `/management/schedule` | `booking-waitlist.test.ts`, `REG-09`, `REG-11`, `R7-03` | **Implemented & Verified** |
| **12. Personal Training (PT) Appointments** | `FR-12.1..12.14` (14) | `BR-12..17`, `BR-21` | `bookingHandlers.ts` (`bookPersonalTrainingAppointmentCmd`), `conflicts.ts`, `allocation.ts` | `/member/pt`, `/trainer/pt`, `/reception/bookings` | `P5-06`, `AC-10`, `domain.test.ts` | **Implemented & Verified** |
| **13. Facilities, Equipment & Maintenance** | `FR-13.1..13.17` (17) | `BR-12..14`, `BR-19`, `BR-20` | `schedulingHandlers.ts` (`setEquipmentMaintenanceCmd`, `resolveMaintenanceImpactCaseCmd`), `governanceHandlers.ts` (`createFacilityClosureCmd`), `impact.ts`, `allocation.ts` | `/facility`, `/management/facility`, `/management/maintenance`, `/management/settings` | `P5-01`, `R6-B03`, `REG-24..37`, `R7-01`, `R7-02` | **Implemented & Verified** |
| **14. Facility Access, Zone Entry & Attendance** | `FR-14.1..14.19` (19) | `BR-02`, `BR-07`, `BR-10`, `BR-11`, `BR-22..25` | `specifications.ts`, `schedulingHandlers.ts` (`checkInMemberCmd`, `enterZoneCmd`, `checkOutMemberCmd`, `markBookingAttendanceCmd`, `correctBookingAttendanceCmd`), `tierHandlers.ts` (`redeemGuestPassCmd`, `markGuestPassAttendanceCmd`) | `/member/pass`, `/reception/check-in`, `/trainer/attendance`, `/management/attendance` | `attendance-access.test.ts`, `P4-01`, `P5-01`, `P5-02`, `R6-B01`, `R7-02`, `R7-03` | **Implemented & Hardened** |
| **15. Orders, Payments, Invoices & Refunds** | `FR-15.1..15.21` (21) | `BR-05`, `BR-06`, `BR-09`, `BR-26..28` | `membershipHandlers.ts`, `governanceHandlers.ts` (`processRefundCmd`), `tierDomain.ts` | `/checkout/:planId`, `/finance/*`, `/management/finance`, `/member/invoices` | `finance-rbac-persistence.test.ts`, `P7-M15..M19`, `R7-09`, `R7-10` | **Implemented (Single-Actor Authorized Refund Demo)** · Dual-actor approval (`DEC-06` / `BR-28`) explicitly documented |
| **16. Notifications & Member Care** | `FR-16.1..16.12` (12) | `BR-02`, `BR-29` | `transactionBoundary.ts` (`addNotification`), `governanceHandlers.ts` (`markNotificationReadCmd`), `tierHandlers.ts` (`requestTierServiceCmd`) | Workspace Notification Bell, `/member/collection`, `/management/membership-identity` | `domain.test.ts`, `R7-03`, `R7-11` | **Implemented & Verified** |
| **17. Reporting, Analytics & Spatial Visualization** | `FR-17.1..17.17` (17) | `BR-13`, `BR-30` | `spatialAnalytics.ts`, `reporting/` selectors, `ThreeFacilityScene.tsx`, `Floorplan2DCanvas.tsx` | `/management/dashboard`, `/management/reports`, `/management/facility`, `/finance/reports` | `REG-35..37`, `P5-08`, `R7-04` | **Implemented & Parity Proven** (`STANDARD..MAINTENANCE_IMPACT` unified) |
| **18. Administration, Audit Logs & Demo Runner** | `FR-18.1..18.16` (16) | `BR-01`, `BR-02`, `BR-05`, `BR-25`, `BR-31`, `BR-32` | `governanceHandlers.ts` (`updateCenterSettingsCmd`, `advanceDemoClockCmd`, `syncDemoClockToNowCmd`), `storage.ts`, `scenarios.ts` | `/admin/console`, `/admin/staff`, `/admin/audit`, `/management/settings` | `REG-22`, `REG-23`, `P5-04`, `validateSnapshotState` | **Implemented & Verified** |

---

## 2. FRS Acceptance Criteria Coverage (`AC-01` .. `AC-18`)

| AC ID | FRS Criterion Summary | Mapped Test Suite Evidence | Status |
| :--- | :--- | :--- | :--- |
| `AC-01` | Valid website trial -> schedule -> convert once -> no duplicate member + release trial slot | `domain.test.ts`, `P5-02`, `P5-03` | VERIFIED |
| `AC-02` | Suspended/locked account blocked across routes, booking, notifications | `P5-05`, `R7-05` (`phase8-integrity-and-prestige.test.ts`) | VERIFIED |
| `AC-03` | Contract preserves PlanVersion price/policy snapshot; idempotency rejects conflicting retry | `REG-06`, `P5-06`, `R7-09`, `R7-10` | VERIFIED |
| `AC-04` | Off-Peak package rejects 17:00 class & out-of-window zone entry; permits valid morning window | `REG-01` (`phase3-audit-regressions.test.ts`) | VERIFIED |
| `AC-05` | Freeze respects `allowFreeze`/`maxFreezeDays`, cancels affected bookings/holds & extends end date | `REG-02`, `REG-03`, `domain.test.ts #21` | VERIFIED |
| `AC-06` | 8 Reformers with 1 out-of-service & 6 occupied -> 7th booking succeeds w/ unique unit; 8th blocked | `P5-03`, `R7-01` (`phase8-integrity-and-prestige.test.ts`) | VERIFIED |
| `AC-07` | FIFO waitlist joins w/ 0 credit reservation; cancel -> 1 hold + offer; accept reserves credit once | `booking-waitlist.test.ts`, `REG-09`, `R7-03` | VERIFIED |
| `AC-08` | Reschedule moves hold cleanly; target failure leaves original booking, credit & unit intact | `REG-07`, `REG-08`, `R7-03` | VERIFIED |
| `AC-09` | Outside trainer shift / overlap rejected; recurring series previews conflicts accurately | `REG-12..15` (`phase3-audit-regressions.test.ts`) | VERIFIED |
| `AC-10` | PT booking & cancellation releases trainer, studio room & equipment cleanly | `domain.test.ts`, `P5-06` | VERIFIED |
| `AC-11` | Maintenance reduces capacity cleanly, flags excess cases, blocks `MARK_RESOLVED` until cleared | `REG-24`, `REG-25`, `R6-B03`, `R7-01` | VERIFIED |
| `AC-12` | Facility check-in & class arrival deduct 0 credits; trainer `PRESENT` consumes 1; idempotent | `attendance-access.test.ts` | VERIFIED |
| `AC-13` | `NO_SHOW` forfeits or restores per policy; `ARRIVED` never self-promotes to `PRESENT` | `attendance-access.test.ts`, `R6-B01`, `R7-03` | VERIFIED |
| `AC-14` | Pilates-only member blocked from Gym zone; out-of-window arrival handled separately from entry; no double checkout | `P4-01`, `P5-02`, `attendance-access.test.ts` | VERIFIED |
| `AC-15` | Failed payment stays failed on replay; partial/fractional/exceeding refunds blocked; full refund terminates contract | `finance-rbac-persistence.test.ts`, `P5-06` | VERIFIED |
| `AC-16` | Spatial telemetry excludes future bookings from live occupancy; current maintenance preserves completed history | `REG-35..37`, `P5-08`, `R7-04` | VERIFIED |
| `AC-17` | `DemoClock` sequences expiry/offers/completion monotonically; rejects backward wall-clock drift | `REG-22`, `REG-23`, `P7-M09`, `P7-M10` | VERIFIED |
| `AC-18` | Storage persists reload state, validates snapshots atomically before replacing, reports save errors | `storage.ts`, `finance-rbac-persistence.test.ts`, `P7-M25` | VERIFIED |

---

## 3. Open Group 10 FRS Decisions (`DEC-01` .. `DEC-08` — Working Assumptions)

All eight Group 10 FRS open decisions carry source status **`Chờ thống nhất`** and MUST NOT be unilaterally closed by the coding agent:

| Decision ID | FRS Topic | Source Status | Active Frontend Demo Assumption (Pending Confirmation) |
| :--- | :--- | :--- | :--- |
| `DEC-01` | Single-center scope & demo payment/comms boundaries | `Chờ thống nhất` | Single center (182 Nguyen Luong Bang, HCMC, `Asia/Ho_Chi_Minh`); simulated VietQR/cash & in-app notifications |
| `DEC-02` | Off-Peak hours, booking horizon, cancel/reschedule deadlines, offer expiry & windows | `Chờ thống nhất` | `06:00–16:00` Off-Peak, `7–21d` tier advance window, `4h` free cancel, `30m` waitlist offer, `classArrivalOpenBeforeMinutes=45m`, `attendanceOpenBeforeMinutes=30m` |
| `DEC-03` | Freeze allowances, consecutive renewal vs standalone start dates | `Chờ thống nhất` | Per-plan `PolicySnapshot` (`allowFreeze`, `maxFreezeDays`), explicit `startsAt` option |
| `DEC-04` | Whether finite open-access passes consume per-visit | `Chờ thống nhất` | Unlimited open-access seeded; finite open-access consumes once per `FacilityVisit` |
| `DEC-05` | No-show, excused absence & unresolved `ARRIVED`/`ABSENT` finalization | `Chờ thống nhất` | Configurable `noShowFinalizeAfterMinutes` (`15m` default); `ARRIVED` without `PRESENT` finalizes per center exception policy |
| `DEC-06` | Refund limits, composite bundle weighting & maker-checker approval separation | `Chờ thống nhất` | **Explicit Single-Authorized Refund Simulation** (`MANAGE_REFUNDS` capability); maker-checker split noted for backend Phase 2 (`BR-28`) |
| `DEC-07` | RBAC permission matrix, M/S/C priority & test scope | `Chờ thống nhất` | Canonical 6-role RBAC (`PUBLIC`, `MEMBER`, `RECEPTION`, `TRAINER`, `MANAGER`, `FINANCE`, `ADMIN`) |
| `DEC-08` | Historical snapshot metrics & period boundaries | `Chờ thống nhất` | `[start, end)` Vietnam intervals; `0/0` explicit empty/no-data states |

---

## 4. Phase 7/8 Change Register (`Status: Chờ xử lý / Pending Group Approval`)

Per FRS Section `I.2` *(Quản lý thay đổi)*, the following Phase 7 & Phase 8 extensions extend beyond the original `N10-KINETIQ-FRS` 18 subsystems and are formally registered here with **`Chờ xử lý / Pending`** approval status (NEVER marked approved without group sign-off):

| Change ID | Scope / Subsystem Addition | Rationale & Link to Phase 7/8 Work | Linked Artifacts & Code | Status |
| :--- | :--- | :--- | :--- | :--- |
| **CR-P8-01** | **Membership Tier Identity (`CORE` / `PRO` / `ELITE` / `APEX`) & `MembershipTierPolicyVersion`** | Non-breaking prestige tier classification above existing 8 plans with distinct-plan `APEX` multi-contract safeguard (`R7-08`) and auditable period closing (`R7-07`). | `tierDomain.ts`, `tierHandlers.ts`, `R7-07`, `R7-08` | **Chờ xử lý / Pending** |
| **CR-P8-02** | **3D Metal Membership Cards (`MembershipCard`, `CardArtworkVersion`) & Serial Validation** | Digital/metal identity card (`PENDING_ISSUANCE`..`REPLACED`), strict terminal `REVOKED` guard + command idempotency (`R7-06`), gate lookup parity. | `CardStudio360.tsx`, `MembershipCoverflow.tsx`, `tierHandlers.ts` | **Chờ xử lý / Pending** |
| **CR-P8-03** | **Promotional Offers & Immutable Pricing Snapshots (`PromotionalOffer`, `AppliedDiscountSnapshot`)** | Tier-gated discounts with date bounds, usage caps, and immutable snapshot freeze on `Order` / `Invoice` / `BenefitUsageRecord` (`R7-09`, `R7-10`). | `tierDomain.ts`, `membershipHandlers.ts`, `types.ts` | **Chờ xử lý / Pending** |
| **CR-P8-04** | **Resource-Aware Guest Passes (`FACILITY_VISIT` vs `SESSION_PASS`)** | Full guest pass lifecycle (`ISSUED`/`RESERVED` -> `ARRIVED` -> `COMPLETED`/`NO_SHOW`/`CANCELLED`/`EXPIRED`) with shared Reformer allocation (`R7-01`), half-open closure boundary (`R7-02`), and waitlist propagation (`R7-03`, `R7-04`). | `allocation.ts`, `tierHandlers.ts`, `spatialAnalytics.ts` | **Chờ xử lý / Pending** |
| **CR-P8-05** | **Tier Consultation & Concierge Service Requests (`TierServiceRequest`)** | Actionable workflow replacing passive privilege labels so `ELITE`/`APEX` consultation & support benefits schedule and complete end-to-end (`R7-11`). | `tierHandlers.ts`, `/member/collection`, `/management/membership-identity` | **Chờ xử lý / Pending** |
