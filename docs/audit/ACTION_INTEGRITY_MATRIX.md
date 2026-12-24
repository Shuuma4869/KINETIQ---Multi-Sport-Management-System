# KINETIQ — Global Action Integrity Matrix (Phase 5)

> **Status:** `ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`  
> **Owner & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn)  
> **Repository:** https://github.com/Shuuma4869/KINETIQ---Multi-Sport-Management-System

This matrix audits interactive controls, workflows, and service-gateway commands across Public, Member, Reception, Trainer, Finance, Management, Spatial 3D/2D, and Admin views. Every interactive control maps to a real handler, authorization boundary, persistence transition, and user-facing feedback.

---

## 1. Classification Key

- **KEEP**: Works accurately end-to-end with verified state mutation and error handling.
- **IMPROVE**: Functional, enhanced in Phase 4–5 for domain validation, feedback honesty, accessibility, or UI ergonomics.
- **MERGE**: Redundant controls consolidated into one clear control.
- **RELOCATE**: Moved to the rightful role boundary or settings workspace.
- **REMOVE**: Dead, decorative, or misleading label eliminated.

---

## 2. Workspace & Role Boundaries

| Surface / Control | Location | Actor | Action / Handler | Verdict | Phase 4–5 Disposition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/management/settings` Center Settings Form & Preview | `CenterSettingsPage.tsx` | `MANAGER`, `SYSTEM_ADMIN` | `previewCenterSettingsImpact` + `ConfirmDialog` + `updateCenterSettings` | **RELOCATE + IMPROVE** | Dedicated Manager Center Settings with `Edit -> Validate -> Preview Impact -> Resolve -> Confirm -> Commit -> Audit` (including trial & session conflict strategy) |
| `/management/settings` Facility Closures | `CenterSettingsPage.tsx` | `MANAGER`, `SYSTEM_ADMIN` | `previewFacilityClosureImpact` + `createFacilityClosure` + `deleteFacilityClosure` | **IMPROVE** | Previews affected sessions, bookings & trials; defaults to `BLOCK_IF_CONFLICT`; atomic `CANCEL_AND_RESTORE` without resurrecting cancelled bookings on delete |
| Workspace Header Controls (`Saved Locally`, density, audio) | `WorkspaceLayout.tsx` | All Internal Staff | Display Density + Volume Slider + Test Chime in Settings Popover | **MERGE + IMPROVE** | Consolidated display/audio toggles into one Preferences popover |
| `/admin` DemoClock, `DEMO-01..24`, Snapshots, Reset | `AdminPages.tsx` | `SYSTEM_ADMIN` | `advanceDemoClock`, `syncDemoClockToNow`, `importSnapshot`, `resetToSeed` | **KEEP** | Strictly scoped under `/admin` for demonstration and system administration |

---

## 3. Core Business Commands & Safeguards

| Action / Control | File | Actor | Gateway Command | Verdict | Phase 4–5 Disposition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Facility Entry & Zone Entry (`bookingId` or open access) | `ReceptionPages.tsx` / `specifications.ts` | `RECEPTIONIST`, `MANAGER` | `checkInMember`, `enterZone`, `checkOutMember` | **IMPROVE** | Global closure (`!areaId`) enforced everywhere; unified `evaluateClassArrivalEligibility` (`attendanceOpenBeforeMinutes * 3`) eliminates `bookingId` bypass; check-out always permitted |
| CRM `TrialAppointment` Lifecycle | `MembersAndCrmPages.tsx` / `identityHandlers.ts` | `RECEPTIONIST`, `MANAGER` | `scheduleTrialAppointment`, `rescheduleTrialAppointment`, `markTrialAttendance`, `cancelTrialAppointment` | **IMPROVE** | Real `TrialAppointment` entity allocates seats & equipment (7th Reformer lock), exposes Arrived/Completed/No-Show/Reschedule/Cancel buttons, and releases capacity on cancel/no-show |
| Catalog Activation Toggles | `PlansAndCatalogPages.tsx` / `governanceHandlers.ts` | `MANAGER`, `SYSTEM_ADMIN` | `updateDiscipline`, `updateServiceOffering`, `updatePlanStatus` | **IMPROVE** | Inactive plans/disciplines/services blocked in Checkout, TrialForm, Scheduling & PT Appointments |
| Account Role & Status Governance | `PlansAndCatalogPages.tsx` / `identityHandlers.ts` | `SYSTEM_ADMIN` | `previewAccountRoleChangeImpact`, `updateAccountRole`, `updateAccountStatus` | **IMPROVE** | Replaced direct raw `<select>` mutation with `SelectField` + `ConfirmDialog` impact preview (blocks active coach demotion, last admin, invalid links) & audit reason |
| Membership Purchase / Booking / PT / Refund Idempotency | `src/application/shared/idempotency.ts` | `MEMBER`, Staff | `CommandIdempotencyRecord` across 6 critical commands | **IMPROVE** | Canonical payload digest validates full request fields (`startsAt`, `preferredMembershipId`, `reason`) before replay |
| Refund Execution Header & Policy Copy | `FinancePages.tsx` | `ACCOUNTANT`, `MANAGER` | `processRefund` | **IMPROVE** | Accurate single-approval audited workflow copy |

---

## 4. Shared Controls, Spatial 3D/2D & Public Commerce

| Component / Surface | Location | Actor | Interaction | Verdict | Phase 4–5 Disposition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Accessible Portal `SelectField` (Zero Raw `<select>`) | `src/shared/ui/Controls.tsx` + All Pages | All | Portal listbox, Arrow keys, Escape, Typeahead, Search | **IMPROVE** | Eliminated all remaining raw `<select>` & legacy `<Select>` usages across Reception, Admin Staff, Finance, Operations, Trainer, Member, and Checkout |
| Unified `FilterBar` + `PageHeader` + `ConfirmDialog` | `src/shared/ui/Controls.tsx` | All | Horizontal filter layout, active filter count, Reset button, confirmation modals | **IMPROVE** | Standardized layout alignment and high-impact action confirmations |
| Commercial Hero System | `src/shared/ui/Hero.tsx` + `PublicPages.tsx` | `PUBLIC` | Photo heroes & natural editorial copy | **IMPROVE** | Verified crisp imagery and zero dev jargon |
| Spatial 3D/2D Lifecycle, GLSL & Over-Capacity | `ThreeFacilityScene.tsx`, `FloorPlan2D.tsx`, `spatialAnalytics.ts` | `PUBLIC`, Staff | Incremental scene sync, visible-tab `uTime` loop, delta-time camera, `Focus Unit`, over-capacity `#B42318` | **IMPROVE** | Eliminated WebGL teardown on equipment maintenance; surface over-capacity (`>100%` or over-cap session) accurately in 3D/2D & inspector |
| Public vs Staff Spatial Inspector | `FacilitySpatialViewer.tsx` | `PUBLIC`, Staff | Click equipment/zone in 3D or 2D | **IMPROVE** | Public view hides serial numbers & internal notes; Staff retains maintenance links |
| Duplicate Toast + Handler Audio | Multiple Pages + `Primitives.tsx` | All | `pushToast({ silent: true })` alongside specific cues | **IMPROVE** | Prevents double-firing of Web Audio outcome cues |
