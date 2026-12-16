# KINETIQ — Phase 4 Product Refinement, Operational Excellence & Spatial Report

> **Project:** KINETIQ — Multi-Sport Management System (`Solar Velocity Edition`)  
> **Owner & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)  
> **Branch:** `nguyen-trong-tuan/frontend-demo`  
> **Baseline Commit:** `b712cd1227cffb938bee0aef565258513ee8956e`  
> **Development Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

---

## 1. Executive Summary of Phase 4 Upgrades

Phase 4 focused on eliminating domain bypasses, separating Manager operational governance from System/Demo engineering controls, upgrading shared filter & dropdown architecture across every portal, rewriting customer-facing commercial copy with tailored editorial photography, and modularizing the interactive 3D/2D facility twin with custom WebGL GLSL shaders.

---

## 2. Workstream Breakdown

### Workstream A — Business Integrity & Domain Hardening (`serviceGateway.ts`, `rbac.ts`, `types.ts`)
- **`enterZone` Validation & Physical Occupancy**: Closed bypass where passing explicit `bookingId` skipped opening hours, active member check, zone closures, and arrival window (`-60m..endTime`); entering a new physical zone automatically closes prior active zone occupancy so one member occupies one physical zone at a time.
- **Catalog Activation Enforcement**: Inactive `MembershipPlan` (`updatePlanStatus`), `Discipline`, or `ServiceOffering` records are now strictly blocked from `purchaseMembership`, `submitTrialLead`, `createSession`, `createRecurringSeries`, and `bookPersonalTrainingAppointment`.
- **CRM Trial Slot Validation**: `updateLeadStatus` transitioning to `TRIAL_SCHEDULED` now requires either an eligible published `trialSessionId` with capacity or an opening-hours `trialScheduledAt` timestamp (`MembersAndCrmPages.tsx` adds dedicated 2-mode trial scheduler dialog).
- **Idempotency Completeness**: Tightened `purchaseMembership` (`startsAt`), `createBooking` (`preferredMembershipId`), and `processRefund` (`reason`) idempotency payload comparisons.
- **Account Governance Guardrails**: Prevented self-suspension/self-demotion and protected the last active `SYSTEM_ADMIN` account; validated `MEMBER`/`TRAINER`/`PUBLIC` linkage constraints on role updates.
- **Center Settings & Facility Closures**: Implemented `updateCenterSettings`, `previewCenterSettingsImpact`, `previewFacilityClosureImpact`, `createFacilityClosure` (with optional `CANCEL_AND_RESTORE` 100% credit restoration and notifications), and `deleteFacilityClosure`.

### Workstream B — Operational Separation & Header Declutter
- **Manager Center Settings (`/management/settings`)**: Created [`src/pages/management/CenterSettingsPage.tsx`](../../src/pages/management/CenterSettingsPage.tsx) for Center Info, Operating Hours (with impact warning), Policies, and Facility Closures, routed in [`AppRouter.tsx`](../../src/app/router/AppRouter.tsx) instead of `AdminAndDemoControlPage`.
- **Header Streamlining (`WorkspaceLayout.tsx`)**: Removed redundant permanent `"Saved Locally"` pill from the header (showing persistence indicator only on active save/warning/error states), removed exposed `DemoClock:` prefix in non-Admin operational views, and consolidated Display Density + Sound Volume + Preview Chime into a tidy Preferences popover.

### Workstream C — Shared Control Architecture (`Primitives.tsx`, `Controls.tsx`)
- Fixed `Select` wrapper container width (`w-full` vs explicit width trigger bug).
- Built portal-based `SelectField` (keyboard navigation `ArrowUp`/`ArrowDown`/`Home`/`End`/`Enter`, `Escape`, typeahead, optional search, `ChevronDown` rotation, viewport collision handling), `FilterBar` (active filter count badge + reset + live count), `PageHeader`, and `ConfirmDialog`.
- Migrated filters and forms across `TimetablePage`, `ScheduleCalendarPage`, `BookingsManagementPage`, `MembersListPage`, `LeadsCrmPage`, `MembershipsListPage`, `StaffAccessPage`, `InvoicesPage`, `PaymentsCollectionPage`, `TrainerDashboardPage`, `TrainerProfileIssuePage`, `ReceptionMembersPage`, `ReceptionSalesPage`, `ReceptionBookingsPage`, `MemberExplorePage`, `MemberWaitlistPage`, and `TrialForm`, plus clamped `safePage` across filtered lists.

### Workstream D — Commercial Copywriting & Hero System (`Hero.tsx`, `PublicPages.tsx`, `HomePage.tsx`)
- Created [`src/shared/ui/Hero.tsx`](../../src/shared/ui/Hero.tsx) (`CommercialPhotoHero`, `MinimalPageHeader`).
- Generated 3 dedicated local 16:9 architectural fitness hero visuals (`hero_timetable_class_*.jpg`, `hero_trainers_coaching_*.jpg`, `hero_plans_membership_*.jpg`) registered in [`src/shared/assets/manifest.ts`](../../src/shared/assets/manifest.ts).
- Rewrote customer-facing copy on `HomePage` and `PublicPages` to remove software-architecture jargon (`PlanVersion`, `CreditLedger`, `CreditBucket`, `OPEN_ACCESS`, `GROUP_CLASS`, `DEMO-01`) while dynamically reflecting center settings (`openHour`, `closeHour`, `cancellationDeadlineHours`, `waitlistOfferDurationMinutes`).

### Workstream E — Modular 3D Spatial Architecture & GLSL Shaders (`src/widgets/facility-viewer/`)
- Extracted modular components under `spatial/`:
  - [`spatial/shaders.ts`](../../src/widgets/facility-viewer/spatial/shaders.ts): Custom GLSL WebGL shaders (`createZoneOverlayShaderMaterial`, `createSelectionRimShaderMaterial`, `createMaintenanceStripeMaterial`).
  - [`spatial/CameraController.ts`](../../src/widgets/facility-viewer/spatial/CameraController.ts): Smooth exponential preset camera transitions with user interaction cancel.
  - [`spatial/geometryBuilders.ts`](../../src/widgets/facility-viewer/spatial/geometryBuilders.ts): Scaled ~850m² floorplate, glass studio partitions with mullions, reception counter & entry gates, oak/steel Reformers with shoulder rests & footbars, calibrated squat racks, and maintenance warning hazard strips.
- Unified 5 display modes (`STANDARD`, `PHYSICAL_OCCUPANCY`, `BOOKING_UTILIZATION`, `EQUIPMENT_AVAILABILITY`, `MAINTENANCE_IMPACT`), removed redundant overlay button & unlabelled HUD icons, separated Public vs Staff inspector details, and preserved underlying data overlay fill colors on selection across both 3D & 2D (`FloorPlan2D.tsx`).

### Workstream F & G — Motion, Audio, Regression & Browser Evidence
- Wired `AnimatePresence` + `motion` transitions on `Dialog`, `Drawer`, `ToastHost`, `SelectField`, and `CommercialPhotoHero` honoring `prefers-reduced-motion`.
- Deduplicated overlapping Web Audio + Toast sound cues via explicit `silent: true` on coordinated events.
- Documented action dispositions in [`ACTION_INTEGRITY_MATRIX.md`](./ACTION_INTEGRITY_MATRIX.md) and added `P4-01..P4-06` automated regressions in [`src/tests/phase4-business-and-ui.test.ts`](../../src/tests/phase4-business-and-ui.test.ts).
