# KINETIQ — Phase 5 Business Integrity Report

- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Branch:** `nguyen-trong-tuan/frontend-demo`
- **Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

---

## 1. Phase 5 Critical Finding Remediation Matrix (`P5-01` .. `P5-07`)

| Finding | Scope & Root Gap Identified at `9c5917a` | Implemented Remediation | Automated Verification Evidence |
| :--- | :--- | :--- | :--- |
| **P5-01: Global Facility Closure** | `evaluateFacilityAccessEligibility` previously evaluated closures only inside `if (area)`, letting `checkInMember` (no `areaId`) bypass whole-facility closures (`!c.areaId`). | Evaluated whole-facility closures (`!c.areaId`) unconditionally before `if (area)` in `src/domains/bookings/specifications.ts`; blocked `checkInMember`, `enterZone`, `createBooking`, `bookPersonalTrainingAppointment`, and `scheduleTrialAppointment` during active closures while preserving `checkOutMember` for active visits. | `phase5-excellence.test.ts` (`P5-01`) |
| **P5-02: Unified Access & Arrival Eligibility** | Split `-60m` vs `-45m` arrival windows and separate `bookingId` branch risked inconsistent account/closure/membership checks. | Created shared `evaluateClassArrivalEligibility` and `getClassArrivalWindowMinutes(state)` (`attendanceOpenBeforeMinutes * 3`) in `src/domains/bookings/specifications.ts`; enforced active member, active linked account, opening hours, global/zone closures, active membership, and identical arrival window across `checkInMember` and `enterZone`. | `phase4-business-and-ui.test.ts` (`P4-01`), `phase5-excellence.test.ts` (`P5-02`) |
| **P5-03: Resource-Aware `TrialAppointment`** | Trial scheduling previously only tagged strings onto `Lead` without creating an allocated entity or reserving seats/machines. | Added `TrialAppointment` domain model (`src/domains/shared/types.ts`), `scheduleTrialAppointmentCmd`, `rescheduleTrialAppointmentCmd`, `cancelTrialAppointmentCmd`, and `markTrialAttendanceCmd` (`src/application/identity/identityHandlers.ts`), integrated active trials into `computeEffectiveSessionCapacity` (`src/domains/scheduling/conflicts.ts`), seeded `trl_seed_002` in `seedData.ts`, and wired full CRM UI actions in `MembersAndCrmPages.tsx`. | `phase4-business-and-ui.test.ts` (`P4-03`), `phase5-excellence.test.ts` (`P5-03`) |
| **P5-04: Center Settings Consistency** | `updateCenterSettings` could narrow operating hours without checking existing sessions/trials, and UI lacked full resolution + confirmation flow. | Added `previewCenterSettingsImpactQuery` (covering both sessions and active `TrialAppointment`s), `resolutionStrategy` (`BLOCK_IF_CONFLICT` vs `CANCEL_AND_RESTORE_IMPACTED`) in `src/application/admin/governanceHandlers.ts`, and upgraded `CenterSettingsPage.tsx` with `Edit -> Validate -> Preview Impact -> Resolve -> Confirm -> Commit -> Audit`. | `phase4-business-and-ui.test.ts` (`P4-04`), `phase5-excellence.test.ts` (`P5-04 & P5-05`), `verify-browser.mjs` |
| **P5-05: Facility Closure Lifecycle** | `createFacilityClosure` allowed omitting `handleAffectedSessions` and UI closure preview omitted trial counts. | Defaulted `createFacilityClosureCmd` to `BLOCK_IF_CONFLICT`, cancelled overlapping sessions and trials atomically under `CANCEL_AND_RESTORE`, restored 100% credits + `RELEASE` ledger transactions, preserved cancelled state on `deleteFacilityClosureCmd`, and surfaced `affectedTrialsCount` in `CenterSettingsPage.tsx`. | `phase4-business-and-ui.test.ts` (`P4-04`), `phase5-excellence.test.ts` (`P5-04 & P5-05`) |
| **P5-06: Complete Canonical Idempotency** | PT appointment idempotency omitted `preferredMembershipId` and canonical payload digests varied across mutations. | Introduced `CommandIdempotencyRecord` and canonical digest helpers (`src/application/shared/idempotency.ts`) across `purchaseMembership`, `createBooking`, `rescheduleBooking`, `bookPersonalTrainingAppointment`, `scheduleTrialAppointment`, and `processRefund`. | `phase4-business-and-ui.test.ts` (`P4-06`), `phase5-excellence.test.ts` (`P5-06`) |
| **P5-07: Account Governance** | `StaffAdminPage` used a raw `<select>` that updated RBAC role directly on `onChange`. | Added `previewAccountRoleChangeImpactQuery` blocking last `SYSTEM_ADMIN` demotion, `PUBLIC` assignment, missing `trainerId`/`memberId`, and active coaches with published sessions; replaced raw `<select>` with portal `SelectField` + `ConfirmDialog` (with audit reason) for role and status changes in `PlansAndCatalogPages.tsx`. | `phase4-business-and-ui.test.ts` (`P4-05`), `phase5-excellence.test.ts` (`P5-07`), `verify-browser.mjs` |

---

## 2. Conservation & Hardened Test Assertions

- **Entitlement Ledger Conservation:** Verified `available + reserved + consumed + forfeited + expired === issued + netAdjustments` across all `800+` seeded buckets (`entitlement-ledger.test.ts`) and post-mutation state (`phase5-excellence.test.ts` `P5-08`).
- **Phase 4 Shallow Test Remediation (`src/tests/phase4-business-and-ui.test.ts`):**
  - `P4-01`: Replaced conditional `if (bkPil)` with deterministic creation and assertion of `bkPil` + arrival window rejection.
  - `P4-04`: Verified pre/post member bucket `availableCredits`, `RELEASE` ledger transaction count, and member notification emission.
  - `P4-06`: Added explicit replay verification and `preferredMembershipId` conflict rejection on `createBooking`.
