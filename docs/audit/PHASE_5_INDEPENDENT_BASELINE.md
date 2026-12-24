# KINETIQ Phase 5 — Independent Baseline & Verification Snapshot

- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Branch:** `nguyen-trong-tuan/frontend-demo`
- **Audit Baseline Commit:** `9c5917a53cbaf9b45e1cb60d79df4d4840fb528e`
- **Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**
- **Baseline Screenshot Archive:** `docs/screenshots/phase-5/before/`

---

## 1. Automated Pre-Flight Verification at `9c5917a`

| Check | Command | Observed Result | Notes |
| :--- | :--- | :--- | :--- |
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) | Strict TypeScript verified across `src/`. |
| ESLint | `npm run lint` (`eslint src`) | **PASS** (0 errors) | Executed cleanly without warnings or errors. |
| Vitest Domain & Regression Suite | `npm run test` (`vitest run`) | **PASS** (7 files / 74 tests, 6.89s) | Includes `domain.test.ts` (18), `phase3-audit-regressions.test.ts` (34), `phase4-business-and-ui.test.ts` (6), `booking-waitlist.test.ts` (6), `finance-rbac-persistence.test.ts` (4), `entitlement-ledger.test.ts` (3), `attendance-access.test.ts` (3). |
| Vite Production Build | `npm run build` | **PASS** (935ms) | Notice: `ThreeFacilityScene` (`584.32 kB`) and main `index` (`767.31 kB`) chunks exceed 500 kB; optimize chunk splitting where safe. |

---

## 2. Independent Code & Product Findings Verified Directly in Source (`9c5917a`)

1. **Global Facility Closure Bypass (`src/domains/bookings/specifications.ts:69-83`, `src/mocks/handlers/serviceGateway.ts:2585`):**
   - `evaluateFacilityAccessEligibility` checks `state.closures` only inside `if (area)`. Calling `evaluateFacilityAccessEligibility(draft, member.id)` without `areaId` (during `checkInMember`) skips whole-facility (`!c.areaId`) closures.
2. **Split Arrival Eligibility Window (`src/mocks/handlers/serviceGateway.ts:2624`, `:2725` vs `:2742`):**
   - `checkInMember` and explicit `bookingId` checks enforce `-60` minutes before `session.startTime`, whereas auto-matched class arrival in `enterZone` uses `-45` minutes via duplicated inline logic rather than a shared evaluator driven by settings.
3. **Missing `TrialAppointment` Model & Capacity Lock (`src/domains/shared/types.ts`, `src/domains/scheduling/conflicts.ts:102-146`):**
   - Scheduling a trial only writes `trialSessionId` / `trialScheduledAt` onto `Lead` without creating an allocated `TrialAppointment` entity, reserving equipment units, or counting active trial appointments inside `computeEffectiveSessionCapacity` — allowing the final operational seat/machine (e.g., 7th Pilates Reformer) to be double-booked by both a trial lead and a member booking.
4. **Permissive `CenterSettings` & `FacilityClosure` Conflict Handling (`src/mocks/handlers/serviceGateway.ts:3652-3766`):**
   - `updateCenterSettings` saves narrower operating hours even when upcoming sessions, bookings, or trial leads fall outside those hours.
   - `createFacilityClosure` declares `handleAffectedSessions` as optional, allowing callers that omit it to insert an overlapping closure without blocking or resolving affected sessions.
5. **Incomplete Command Idempotency (`src/mocks/handlers/serviceGateway.ts:1656-1674`):**
   - `bookPersonalTrainingAppointment` idempotency guard omits `preferredMembershipId` and compares against resolved session properties rather than a canonical request fingerprint; idempotency checks vary across gateway mutations.
6. **Direct Native `<select>` Role Mutation & Remaining Native Selects:**
   - `src/pages/management/PlansAndCatalogPages.tsx:674` invokes `serviceGateway.updateAccountRole` directly from native `<select onChange>` without confirmation or impact preview.
   - Additional raw `<select>` elements remain at `src/pages/reception/ReceptionPages.tsx:320` and `src/shared/ui/Primitives.tsx:159, :550`.
7. **Monolithic Gateway File (`src/mocks/handlers/serviceGateway.ts`, 3,996 lines):**
   - Single-file command/query handler concentrates Identity/CRM, Membership/Entitlements, Operations/Scheduling, Billing/Finance, and Clock/System logic, inflating cognitive complexity and hindering Stage 4 service extraction.
8. **Spatial Lifecycle, Shader Loop & Architecture Parity (`src/widgets/facility-viewer/ThreeFacilityScene.tsx`, `FloorPlan2D.tsx`, `spatialAnalytics.ts`):**
   - `ThreeFacilityScene.tsx:240` includes `[db.areas, db.equipment, webglFailed]` in its primary `WebGLRenderer` `useEffect`, causing complete WebGL renderer teardown and rebuild whenever equipment maintenance status changes.
   - `uTime` only increments while OrbitControls damping or RAF callbacks are triggered externally rather than via a smooth visible-shader scheduler + `visibilitychange` throttling.
   - `SpatialCameraController.flyTo` uses frame-rate-dependent fixed `lerp(..., 0.14)` (`CameraController.ts:88-89`) rather than normalized delta-time exponential damping.
   - `ratioPercent` in `spatialAnalytics.ts` clamps at `100` (`Math.min(100, ...)`), obscuring over-capacity alerts (`> 100%`) when maintenance leaves bookings above remaining machines.
9. **Shallow Assertions Identified in Phase 4 Tests (`src/tests/phase4-business-and-ui.test.ts`):**
   - `P4-01` skips the arrival-window assertion if `bkPil` is falsy (`if (bkPil)`); `P4-04` does not verify member credit balances, ledger `RELEASE` transactions, or notifications; `P4-06` omits collision testing for differing `preferredMembershipId`.
