# KINETIQ — Complete Route Inventory & Verification Matrix

Audited against [`src/app/router/AppRouter.tsx`](../../src/app/router/AppRouter.tsx) on branch `feat/phase2-frontend-completion`.

## 1. Public Website Routes (`PublicLayout`)

| Route | Component | Authorized Roles | Main Business Purpose | Primary Actions | Status | Reproducible Issues Found | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/` | `HomePage` | `PUBLIC` (All) | 15-section editorial showcase, live timetable, zones, FAQs, trial CTA | Browse disciplines, filter live classes, navigate to trial/login | Complete | None | Browser + Screenshot `01-landing-page.png` |
| `/about` | `AboutPage` | `PUBLIC` (All) | Studio philosophy & architectural story | Navigate to facility & plans | Complete | None | Browser HTTP 200 |
| `/disciplines` | `DisciplinesPage` | `PUBLIC` (All) | 5 disciplines & 3 delivery modes overview | Open discipline detail | Complete | None | Browser HTTP 200 |
| `/disciplines/:slug` | `DisciplineDetailPage` | `PUBLIC` (All) | Discipline deep-dive, services & live classes | Inspect services, go to trial | Complete | None | Browser + Screenshot `02-discipline-pilates-reformer.png` |
| `/classes`, `/timetable` | `TimetablePage` | `PUBLIC` (All) | Shared live timetable across published classes | Filter by discipline, inspect capacity | Complete | None | Browser + Screenshot `03-public-timetable.png` |
| `/trainers` | `TrainersPage` | `PUBLIC` (All) | Directory of 18 trainers & certifications | Search/filter trainers, open detail | Complete | None | Browser HTTP 200 |
| `/trainers/:id` | `TrainerDetailPage` | `PUBLIC` (All) | Trainer bio, qualifications & assigned classes | View upcoming classes | Complete | None | Browser HTTP 200 |
| `/membership-plans` | `PlansPage` | `PUBLIC` (All) | Transparent 8 plans with PlanVersion metadata | Compare plans, proceed to login/trial | Complete | None | Browser + Screenshot `04-membership-pricing.png` |
| `/facility` | `PublicFacilityPage` | `PUBLIC` (All) | Interactive 3D/2D spatial facility tour | Toggle 3D/2D, heatmap, inspect `REF-08` | Complete | Fixed 2D SVG overlap & scroll issue in `FloorPlan2D.tsx` | Browser + Screenshots `05` & `06` |
| `/trial` | `TrialPage` | `PUBLIC` (All) | Public trial registration funnel (`DEMO-01`) | Submit trial lead into shared CRM | Complete | None | Browser E2E Verified |
| `/contact` | `ContactPage` | `PUBLIC` (All) | Studio location & contact hours | Navigate to trial/FAQ | Complete | None | Browser HTTP 200 |
| `/faq` | `FaqPage` | `PUBLIC` (All) | Searchable 13-item operational FAQ | Search & expand accordions | Complete | None | Browser HTTP 200 |
| `/policies` | `PoliciesPage` | `PUBLIC` (All) | 8 policy & SLA modules (4h cancel, 30m waitlist) | Inspect SLA parameters | Complete | None | Browser HTTP 200 |
| `/login` | `LoginPage` | `PUBLIC` | Credential login & Quick Demo Switcher | Sign in across 7 demo accounts | Complete | None | Browser + Screenshot `07-login.png` |
| `/register` | `RegisterPage` | `PUBLIC` | Self-registration creating Member + UserAccount | Register with duplicate check | Complete | None | Route & Gateway Verified |
| `/forgot-password` | `ForgotPasswordPage` | `PUBLIC` | Demo password reset guidance | View demo credential info | Complete | None | Route Verified |
| `/unauthorized` | `UnauthorizedPage` | Authenticated | RBAC denial notice | Return to authorized portal | Complete | None | Route Guard Verified |

---

## 2. Member Portal Routes (`MemberLayout` — Strict Role: `MEMBER`)

| Route | Component | Authorized Roles | Main Business Purpose | Primary Actions | Status | Reproducible Issues Found | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/member` | `MemberHomePage` | `MEMBER` | Wallet summary, pending waitlist offers, upcoming schedule | Accept waitlist offer, open QR/checkout/explore | Complete | Fixed tablet nav overflow (`768px-1024px`) & mobile toast offset | Browser + Screenshots `08` & `18` |
| `/member/explore` | `MemberExplorePage` | `MEMBER` | Discover upcoming classes with live eligibility check | Filter by discipline/coach, open booking | Complete | None | Browser HTTP 200 |
| `/member/classes/:id` | `MemberClassDetailPage` | `MEMBER` | Machine-capped capacity, cutoff preview & booking (`DEMO-05`) | Choose eligible plan, book or join waitlist | Complete | Added multi-membership selector (`preferredMembershipId`) | Browser E2E + Screenshot `09` |
| `/member/bookings` | `MemberBookingsPage` | `MEMBER` | Upcoming & historical bookings | Cancel with policy preview dialog | Complete | Added explicit credit restore/forfeit confirmation dialog | Browser + Dialog Verified |
| `/member/waitlist` | `MemberWaitlistPage` | `MEMBER` | Waitlist queue entries & 30-min offers (`DEMO-06..08`) | Accept offer, decline offer, leave waitlist | Complete | Fixed broken `CONVERTED` filter -> `ACCEPTED`; added `Decline` | Browser + Unit Test Verified |
| `/member/appointments` | `MemberAppointmentsPage` | `MEMBER` | 1-on-1 PT appointment booking (`DEMO-21`) | Select PT service, qualified trainer, slot | Complete | Fixed trainer sync when switching PT service | Browser + Unit Test Verified |
| `/member/memberships` | `MemberMembershipsPage` | `MEMBER` | Active/past memberships & plan launch card | Inspect buckets, launch checkout | Complete | None | Browser HTTP 200 |
| `/member/memberships/:id` | `MemberMembershipDetailPage` | `MEMBER` | PlanVersion snapshot & append-only Entitlement Ledger | Inspect `ISSUE/RESERVE/RELEASE/CONSUME` rows | Complete | None | Browser + Screenshot `10` |
| `/member/checkout` | `CheckoutPage` | `MEMBER` | 3-step Checkout Gateway (`DEMO-03`, `DEMO-15`) | Review VAT 8%, pay via VietQR/VNPAY 3DS/Fail sim | Complete | None | Browser E2E Verified |
| `/member/payments` | `MemberPaymentsPage` | `MEMBER` | Member invoices & refund status history | Filter/search invoices | Complete | None | Browser HTTP 200 |
| `/member/check-in` | `MemberCheckInPassPage` | `MEMBER` | Digital QR Pass (`QR-KNTQ-XXXX`) & visit history | Present QR pass, view facility status | Complete | None | Browser HTTP 200 |
| `/member/notifications` | `MemberNotificationsPage` | `MEMBER` | Member alert inbox | Filter unread, mark read | Complete | None | Browser HTTP 200 |
| `/member/profile` | `MemberProfilePage` | `MEMBER` | Edit member contact & emergency info | Update profile (`version` bump) | Complete | None | Browser HTTP 200 |
| `/member/settings` | `MemberSettingsPage` | `MEMBER` | Locale (VI/EN) & WebAudio controls | Toggle sound/volume & language | Complete | None | Browser HTTP 200 |

---

## 3. Reception Workspace Routes (`WorkspaceLayout mode="RECEPTION"` — Strict Role: `RECEPTIONIST`)

| Route | Component | Authorized Roles | Main Business Purpose | Primary Actions | Status | Reproducible Issues Found | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/reception` | `ReceptionHomePage` | `RECEPTIONIST` | Front-desk overview KPIs | Jump to QR check-in, leads, POS | Complete | None | Browser HTTP 200 |
| `/reception/check-in` | `ReceptionCheckInPage` | `RECEPTIONIST` | QR/manual check-in (`0` class credits) & checkout (`DEMO-12`) | Scan QR, optional class arrival, check-out | Complete | Added `bookingIdToArrive` selector & `try/catch` on checkout | Browser E2E + Screenshot `14` |
| `/reception/members` | `ReceptionMembersPage` | `RECEPTIONIST` | Search 600+ member directory | Filter by status, open member 360 | Complete | None | Browser E2E Verified |
| `/reception/members/:id` | `MemberDetailPage` | `RECEPTIONIST` | Member profile, memberships & activity view | Inspect overview, add staff notes | Complete | None | Browser HTTP 200 |
| `/reception/leads` | `LeadsCrmPage` | `RECEPTIONIST` | Trial Lead CRM & deduplicated conversion (`DEMO-02`) | Update lead status, convert or link duplicate | Complete | None | Browser E2E Verified |
| `/reception/sales` | `ReceptionSalesPage` | `RECEPTIONIST` | Counter POS Checkout (Cash, VietQR, Card) | Select any member, process POS sale | Complete | None | Browser HTTP 200 |
| `/reception/bookings` | `ReceptionBookingsPage` | `RECEPTIONIST` | Assisted class booking for members | Select member & upcoming class, reserve | Complete | None | Browser HTTP 200 |

---

## 4. Trainer Workspace Routes (`WorkspaceLayout mode="TRAINER"` — Strict Role: `TRAINER`)

| Route | Component | Authorized Roles | Main Business Purpose | Primary Actions | Status | Reproducible Issues Found | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/trainer` | `TrainerDashboardPage` | `TRAINER` | Assigned classes roster | Search/filter assigned classes | Complete | None | Browser HTTP 200 |
| `/trainer/schedule` | `TrainerSchedulePage` | `TRAINER` | Full assigned teaching schedule | Filter by status, open class | Complete | None | Browser HTTP 200 |
| `/trainer/classes/:id` | `TrainerClassAttendancePage` | `TRAINER` | Class attendance marking (`DEMO-13/14/17`) | Mark `PRESENT`/`NO_SHOW`/`EXCUSED_ABSENCE` | Complete | Enforced `assertTrainerSessionScope` & invalid state guards | Browser E2E + Screenshot `15` |
| `/trainer/attendance` | `TrainerDashboardPage` | `TRAINER` | Attendance entry shortcut | Navigate to class roster | Complete | None | Browser HTTP 200 |
| `/trainer/appointments` | `TrainerAppointmentsPage` | `TRAINER` | Assigned 1-on-1 PT appointments | Open PT session attendance | Complete | None | Browser HTTP 200 |
| `/trainer/profile` | `TrainerProfileIssuePage` | `TRAINER` | Availability windows & equipment fault report | Submit equipment maintenance issue | Complete | Added `try/catch` error handling | Browser HTTP 200 |

---

## 5. Finance Workspace Routes (`WorkspaceLayout mode="FINANCE"` — Strict Role: `ACCOUNTANT`)

| Route | Component | Authorized Roles | Main Business Purpose | Primary Actions | Status | Reproducible Issues Found | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/finance` | `FinanceDashboardPage` | `ACCOUNTANT` | Revenue, gross/net collections & Recharts breakdown | Inspect revenue & channel breakdown | Complete | None | Browser HTTP 200 |
| `/finance/invoices` | `InvoicesPage` | `ACCOUNTANT` | Searchable invoices registry (`PAID`/`FAILED`/`REFUNDED`) | Inspect invoice details | Complete | None | Browser HTTP 200 |
| `/finance/payments` | `PaymentsCollectionPage` | `ACCOUNTANT` | Distinct Payments Collection ledger (`DEMO-15`) | Filter by channel/status | Complete | None | Browser HTTP 200 |
| `/finance/refunds` | `RefundManagementPage` | `ACCOUNTANT` | Bounded refund queue & immutable refund ledger (`DEMO-22`) | Execute capped partial/full refund | Complete | Full refund now terminates membership & clears credits | Browser E2E + Screenshot `16` |
| `/finance/reports` | `ReportsExportPage` | `ACCOUNTANT` | Operational & financial reporting + CSV export | Export live CSV datasets | Complete | None | Browser HTTP 200 |

---

## 6. Management & Admin Workspace Routes (`MANAGER` & `SYSTEM_ADMIN`)

| Route | Component | Authorized Roles | Main Business Purpose | Primary Actions | Status | Reproducible Issues Found | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/management` | `ManagementDashboardPage` | `MANAGER` | Operational command center & KPI charts (`DEMO-18`) | Monitor KPIs, drill down alerts | Complete | Fixed header truncation in `WorkspaceLayout.tsx` | Browser + Screenshot `11` |
| `/management/tasks` | `TasksCenterPage` | `MANAGER` | Actionable pending maintenance/lead tasks | Navigate to pending items | Complete | None | Browser HTTP 200 |
| `/management/schedule` | `ScheduleCalendarPage` | `MANAGER` | Multi-resource schedule & recurring series (`DEMO-10/24`) | Create single/recurring sessions with live conflict check | Complete | None | Browser + Screenshot `13` |
| `/management/sessions/:id` | `SessionDetailPage` | `MANAGER` | Capacity breakdown, trainer swap & center cancel | Substitute trainer, cancel with confirmation dialog | Complete | Added cancel confirmation dialog + `try/catch` | Browser HTTP 200 |
| `/management/bookings` | `BookingsManagementPage` | `MANAGER` | All 1,120+ bookings registry | Filter, search, cancel booking | Complete | None | Browser HTTP 200 |
| `/management/waitlist` | `WaitlistManagementPage` | `MANAGER` | Queue entries & 30-min offer monitor | Accept offer on behalf of member | Complete | None | Browser HTTP 200 |
| `/management/members` | `MembersListPage` | `MANAGER` | 600+ member directory + create member | Search, filter, create member | Complete | None | Browser + Screenshot `12` |
| `/management/members/:id` | `MemberDetailPage` | `MANAGER` | Member 360° (freeze/resume, credit adjust, ledger) | Freeze/resume (`DEMO-19/20`), adjust credits | Complete | None | Browser HTTP 200 |
| `/management/leads` | `LeadsCrmPage` | `MANAGER` | CRM trial leads & conversion | Update status, convert/dedupe | Complete | None | Browser HTTP 200 |
| `/management/plans` | `PlansListPage` | `MANAGER` | 8 membership plans catalog | Open plan version manager | Complete | None | Browser HTTP 200 |
| `/management/plans/:id` | `PlanDetailPage` | `MANAGER` | Immutable `PlanVersion` publisher (`DEMO-16`) | Publish `v(n+1)` preserving old holders | Complete | None | Browser HTTP 200 |
| `/management/memberships` | `MembershipsListPage` | `MANAGER` | All memberships registry | Filter by status, inspect member | Complete | None | Browser HTTP 200 |
| `/management/disciplines` | `DisciplinesAdminPage` | `MANAGER` | 5 discipline definitions | View supported delivery modes | Complete | None | Browser HTTP 200 |
| `/management/services` | `ServicesAdminPage` | `MANAGER` | Service offerings & durations/buffers | Inspect default capacity & buffer | Complete | None | Browser HTTP 200 |
| `/management/trainers` | `TrainersAdminPage` | `MANAGER` | 18 trainers & certifications | Search/filter by discipline | Complete | None | Browser HTTP 200 |
| `/management/staff` | `StaffAdminPage` | `MANAGER` | Staff roster & RBAC overview | Filter/search staff | Complete | None | Browser HTTP 200 |
| `/management/facility` | `ManagementFacilityPage` | `MANAGER` | Live 3D/2D spatial twin with maintenance actions | Inspect zones/stations, toggle status | Complete | Fixed 2D Floorplan overlaps | Browser HTTP 200 |
| `/management/rooms` | `RoomsManagementPage` | `MANAGER` | 5 training areas & capacities | View room capacity & exclusivity | Complete | None | Browser HTTP 200 |
| `/management/equipment` | `EquipmentManagementPage` | `MANAGER` | 28 tracked equipment assets (`DEMO-11/23`) | Mark maintenance / restore operational | Complete | None | Browser HTTP 200 |
| `/management/maintenance` | `MaintenanceImpactPage` | `MANAGER` | Work orders & excess-booking impact cases | Open maintenance, resolve excess bookings | Complete | None | Browser HTTP 200 |
| `/management/attendance` | `AttendanceManagementPage` | `MANAGER` | Attendance records registry | Search/filter attendance outcomes | Complete | None | Browser HTTP 200 |
| `/management/finance` | `FinanceDashboardPage` | `MANAGER` | Financial summary view | View revenue metrics | Complete | None | Browser HTTP 200 |
| `/management/reports` | `ReportsExportPage` | `MANAGER` | Operational KPIs & CSV export | Export operational & financial CSVs | Complete | None | Browser HTTP 200 |
| `/management/notifications` | `ManagementNotificationsPage` | `MANAGER` | Management notification log | Inspect alerts | Complete | None | Browser HTTP 200 |
| `/management/audit` | `ManagementAuditPage` | `MANAGER` | Audit log stream | Inspect immutable audit entries | Complete | None | Browser HTTP 200 |
| `/management/settings` | `AdminAndDemoControlPage` | `MANAGER` | Center settings & demo control | Inspect settings & scenarios | Complete | Removed duplicate `SoundLocaleBar` | Browser HTTP 200 |
| `/admin`, `/admin/settings` | `AdminAndDemoControlPage` | `SYSTEM_ADMIN` | `DemoClock`, 24 Scenario Runner, RBAC matrix, Reset | Advance clock, sync real time, run `DEMO-01..24`, reset | Complete | Removed duplicate `SoundLocaleBar` | Browser + Screenshot `17` |
| `/admin/staff` | `StaffAdminPage` | `SYSTEM_ADMIN` | Staff & dynamic RBAC role assignment | Search staff, update account role | Complete | None | Browser HTTP 200 |
| `/admin/audit` | `ManagementAuditPage` | `SYSTEM_ADMIN` | System-wide audit trail | Search/inspect audit records | Complete | None | Browser HTTP 200 |
