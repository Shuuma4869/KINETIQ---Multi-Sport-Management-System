# KINETIQ — Phase 5 Product Quality Report

- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Branch:** `nguyen-trong-tuan/frontend-demo`
- **Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

---

## 1. Modular Application Architecture (`src/application/`)

Decomposed the previously monolithic `3,996`-line `src/mocks/handlers/serviceGateway.ts` into a thin `647`-line facade orchestrating bounded-context command and query modules:

- `src/application/identity/identityHandlers.ts` (`1,185` lines): Authentication, registration, trial leads, `TrialAppointment` scheduling/rescheduling/cancellation/attendance, lead conversion, member profiles, and RBAC account governance.
- `src/application/membership/membershipHandlers.ts` (`592` lines): Plan status, plan versioning, membership checkout, freeze/resume, and entitlement adjustments.
- `src/application/operations/bookingHandlers.ts` (`1,071` lines): Booking eligibility, group booking, 1-on-1 PT appointments, cancellation, atomic reschedule, waitlist queue promotion, and offer lifecycle.
- `src/application/operations/schedulingHandlers.ts` (`1,201` lines): Single/recurring sessions, impact preview, center cancellations, facility check-in, zone access, attendance settlement, and equipment maintenance/impact resolution.
- `src/application/admin/governanceHandlers.ts` (`756` lines): Refunds, notifications, disciplines/services catalog toggles, `CenterSettings`, `FacilityClosure`, and `DemoClock`.
- `src/application/shared/idempotency.ts` (`98` lines) & `src/application/shared/transactionBoundary.ts` (`60` lines): Canonical payload digesting, replay/conflict detection, atomic `cloneState` / `commit`, audit logging, and notification dispatch.

---

## 2. Shared Controls, Dropdown Unification & Role UX

- **Zero Raw `<select>` Elements:** Audited `src/` and replaced all remaining raw `<select>` and native `Select` wrappers in `PlansAndCatalogPages.tsx`, `ReceptionPages.tsx`, `FinancePages.tsx`, `TrainerPages.tsx`, `OperationsPages.tsx`, `MemberPages.tsx`, `CheckoutGatewayPanel.tsx`, and `Primitives.tsx` (`Pagination` rows-per-page pill switcher) with the portal-rendered, keyboard-accessible `SelectField` (`src/shared/ui/Controls.tsx`). Verified `document.querySelectorAll('select').length === 0` across key browser routes.
- **Role-Specific Governance:**
  - `CenterSettingsPage.tsx`: Complete `Edit -> Validate -> Preview Impact -> Resolve -> Confirm -> Commit -> Audit` workflow using `ConfirmDialog` and explicit conflict resolution strategy (`BLOCK_IF_CONFLICT` vs `CANCEL_AND_RESTORE_IMPACTED`).
  - `PlansAndCatalogPages.tsx` (`StaffAdminPage`): Replaced instant role `<select onChange>` with `SelectField` + `ConfirmDialog` displaying `previewAccountRoleChangeImpact` warnings/blocks and optional audit reason.
  - `MembersAndCrmPages.tsx` (`LeadsCrmPage`): Full `TrialAppointment` operational controls (Schedule, Reschedule, Mark Arrived, Complete, No-Show, Cancel with reason) showing allocated equipment codes (e.g. `REF-07`).

---

## 3. Spatial Experience 4.0 (Three.js + WebGL + GLSL + 2D Parity)

- **Incremental WebGL Updates (`ThreeFacilityScene.tsx`, `geometryBuilders.ts`):** Removed `db.equipment` mutable state from the `WebGLRenderer` teardown/init `useEffect` (`[structuralKey, webglFailed]`). Equipment maintenance status, beacon strip colors/emissive state, and GLSL Maintenance Stripe planes now update incrementally without rebuilding the WebGL context.
- **Visible-Tab Shader Clock & Reduced Motion:** Added a throttled (~24 fps) RAF shader loop for `uTime` active only when an area selection rim or maintenance hazard strip is visible, pausing cleanly on `document.hidden` (`visibilitychange`) and respecting `prefersReducedMotion()`.
- **Frame-Rate-Independent Camera (`CameraController.ts`):** Replaced fixed `lerp(..., 0.14)` with normalized delta-time exponential damping (`1 - Math.exp(-8.5 * dt)`) and added `focusPoint()` (`Focus máy` / `Focus Unit`) for inspecting individual machines.
- **Over-Capacity Integrity (`spatialAnalytics.ts`, `FacilitySpatialViewer.tsx`):** Removed `Math.min(100, ...)` clamping in `PHYSICAL_OCCUPANCY`, flagged `isOverCapacity` whenever any active/upcoming class in a zone exceeds effective capacity (`BOOKING_UTILIZATION`), added `#B42318` crimson over-capacity styling to the unified legend and inspector card.

---

## 4. Build Chunking & Performance

Configured Vite/Rolldown vendor `manualChunks` (`three-vendor`, `charts-vendor`, `motion-vendor`) in `vite.config.ts`, reducing the main entry bundle `index` from `786.65 kB` to `425.60 kB` (`127.34 kB` gzip).
