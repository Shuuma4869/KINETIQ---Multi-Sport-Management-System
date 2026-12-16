# KINETIQ — Global Action Integrity Matrix (Phase 4)

> **Status:** `ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`  
> **Owner & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn)  
> **Repository:** https://github.com/Shuuma4869/KINETIQ---Multi-Sport-Management-System

This matrix audits interactive controls, workflows, and service-gateway commands across Public, Member, Reception, Trainer, Finance, Management, Spatial 3D/2D, and Admin views. Every interactive control maps to a real handler, authorization boundary, persistence transition, and user-facing feedback.

---

## 1. Classification Key

- **KEEP**: Works accurately end-to-end with verified state mutation and error handling.
- **IMPROVE**: Functional, enhanced in Phase 4 for domain validation, feedback honesty, accessibility, or UI ergonomics.
- **MERGE**: Redundant controls consolidated into one clear control.
- **RELOCATE**: Moved to the rightful role boundary or settings workspace.
- **REMOVE**: Dead, decorative, or misleading label eliminated.

---

## 2. Workspace & Role Boundaries

| Surface / Control | Location | Actor | Action / Handler | Verdict | Phase 4 Disposition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/management/settings` Center Settings Form & Preview | `CenterSettingsPage.tsx` | `MANAGER`, `SYSTEM_ADMIN` | `serviceGateway.updateCenterSettings` + `previewCenterSettingsImpact` | **RELOCATE + IMPROVE** | Replaced misplaced Admin Demo controls with dedicated Manager Center Settings & Policy Editor |
| `/management/settings` Facility Closures | `CenterSettingsPage.tsx` | `MANAGER`, `SYSTEM_ADMIN` | `previewFacilityClosureImpact` + `createFacilityClosure` + `deleteFacilityClosure` | **IMPROVE** | Added overlap preview & `CANCEL_AND_RESTORE` option (100% credit release + notifications) |
| Workspace Header Controls (`Saved Locally`, density, audio) | `WorkspaceLayout.tsx` | All Internal Staff | Display Density + Volume Slider + Test Chime in Settings Popover | **MERGE + IMPROVE** | Removed redundant static green badge from top bar; consolidated display/audio toggles into one Preferences popover |
| `/admin` DemoClock, `DEMO-01..24`, Snapshots, Reset | `AdminPages.tsx` | `SYSTEM_ADMIN` | `advanceDemoClock`, `syncDemoClockToNow`, `importSnapshot`, `resetToSeed` | **KEEP** | Strictly scoped under `/admin` for demonstration and system administration |

---

## 3. Core Business Commands & Safeguards

| Action / Control | File | Actor | Gateway Command | Verdict | Phase 4 Disposition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Zone Entry (`bookingId` or open access) | `ReceptionPages.tsx` / `serviceGateway.ts` | `RECEPTIONIST`, `MANAGER` | `enterZone` | **IMPROVE** | Enforces active member, hours, zone closure, booking arrival window & auto-exits prior open zone |
| CRM Trial Lead Status & Scheduling | `MembersAndCrmPages.tsx` | `RECEPTIONIST`, `MANAGER` | `updateLeadStatus` + Dialog | **IMPROVE** | `TRIAL_SCHEDULED` now requires real published trial slot or opening-hour timestamp + capacity validation |
| Catalog Activation Toggles | `PlansAndCatalogPages.tsx` / `serviceGateway.ts` | `MANAGER`, `SYSTEM_ADMIN` | `updateDiscipline`, `updateServiceOffering`, `updatePlanStatus` | **IMPROVE** | Inactive plans/disciplines/services blocked in Checkout, TrialForm, Scheduling & PT Appointments |
| Account Role & Status Governance | `PlansAndCatalogPages.tsx` / `serviceGateway.ts` | `SYSTEM_ADMIN` | `updateAccountRole`, `updateAccountStatus` | **IMPROVE** | Prevents self-lockout, demoting/suspending last active `SYSTEM_ADMIN`, invalid `TRAINER`/`PUBLIC` role switches |
| Membership Purchase / Booking Idempotency | `serviceGateway.ts` | `MEMBER`, `RECEPTIONIST`, `MANAGER` | `purchaseMembership`, `createBooking`, `processRefund` | **IMPROVE** | Validates full payload (`startsAt`, `preferredMembershipId`, `reason`) before idempotent replay |
| Refund Execution Header & Policy Copy | `FinancePages.tsx` | `ACCOUNTANT`, `MANAGER` | `processRefund` | **IMPROVE** | Removed misleading "PHÊ DUYỆT KÉP" label where single audited approval record applies |
| Member Free Cancel / Reschedule Deadline | `MemberPages.tsx` | `MEMBER` | `cancelBooking`, `rescheduleBooking` | **IMPROVE** | Computes policy cutoff dynamically from membership snapshot or `db.settings` instead of fixed `4h` |

---

## 4. Shared Controls, Spatial 3D/2D & Public Commerce

| Component / Surface | Location | Actor | Interaction | Verdict | Phase 4 Disposition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `Select` Wrapper Layout Bug (`w-full`) | `src/shared/ui/Primitives.tsx` | All | Inline form & filter dropdowns | **IMPROVE** | Prevented outer wrapper from stretching past narrow widths |
| Accessible Custom `SelectField` | `src/shared/ui/Controls.tsx` | All | Portal listbox, Arrow keys, Escape, Typeahead, Search | **IMPROVE** | Migrated filter bars & pickers across Timetable, Operations, CRM, Finance, Trainer, Reception, Member, TrialForm |
| Unified `FilterBar` + `PageHeader` | `src/shared/ui/Controls.tsx` | All | Horizontal filter layout, active filter count, Reset button | **IMPROVE** | Standardized filter alignment & `safePage` clamping on filtered lists |
| Commercial Hero System | `src/shared/ui/Hero.tsx` + `PublicPages.tsx` | `PUBLIC` | Photo heroes (`hero`, `gym`, `timetableHero`, `trainersHero`, `plansHero`, `facility`, `pilates`) | **IMPROVE** | Replaced plain white text headers & dev jargon with dedicated commercial copy and bespoke imagery |
| Spatial Toolbar (`Overlay` + `<Select>` duplicate) | `FacilitySpatialViewer.tsx` | `PUBLIC`, Staff | 5-mode selector (`STANDARD` + 4 live overlays) | **MERGE + IMPROVE** | Unified into one 5-mode selector, dynamic single legend, explicit icon `aria-label`s |
| Spatial 3D/2D Selection vs Overlay Conflict | `ThreeFacilityScene.tsx`, `FloorPlan2D.tsx`, `spatial/shaders.ts` | `PUBLIC`, Staff | GLSL Shader Rim + Floor Surface + Maintenance Stripes | **IMPROVE** | Zone selection highlights via GLSL Solar Gold perimeter rim instead of overwriting overlay metric colors |
| Public vs Staff Spatial Inspector | `FacilitySpatialViewer.tsx` | `PUBLIC`, Staff | Click equipment/zone in 3D or 2D | **IMPROVE** | Public view hides serial numbers, work orders & internal notes; Staff retains maintenance links |
| Duplicate Toast + Handler Audio | Multiple Pages + `Primitives.tsx` | All | `pushToast({ silent: true })` alongside specific cues | **IMPROVE** | Prevented double-firing of web audio chimes when `scanner.valid`/`payment.success`/`attendance.marked` play |
