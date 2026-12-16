# Test Report & Requirement Traceability Matrix — KINETIQ

## 1. Automated Verification Summary (Observed Execution)

| Check | Command Executed | Outcome | Details |
| :--- | :--- | :--- | :--- |
| **TypeScript Static Check** | `npm run typecheck` (`tsc --noEmit`) | **PASS (0 errors)** | Clean under TypeScript `^5.9.3` across domain, mock gateway, checkout, 3D viewer, UI & tests |
| **ESLint Quality Gate** | `npm run lint` (`eslint src`) | **PASS (0 errors, 0 warnings)** | Flat config (`eslint.config.js`) with `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks` |
| **Vitest Domain & Regression Suite** | `npm run test` (`vitest run`) | **PASS (6/6 files, 68/68 tests, ~6.6s)** | All 34 baseline tests (`DEMO-01..DEMO-24`) + 34 Phase 3 audit regression specs (`REG-01..REG-40`) |
| **Vite Production Bundle** | `npm run build` (`vite build`) | **PASS (built in 530ms)** | `2,819` modules transformed (`index` `735.80 kB`, `ThreeFacilityScene` `578.73 kB`) |
| **Chrome Headless CDP E2E & Scale** | `npm run test:browser` (`scripts/verify-browser.mjs`) | **PASS (36 assertions, 20 PNGs)** | `0` console/page/network errors; zero horizontal overflow across 13 viewports (`320..3840px`) |

See [`docs/audit/PHASE_3_AUDIT_REMEDIATION.md`](./audit/PHASE_3_AUDIT_REMEDIATION.md) for full `AUD-01..AUD-35` regression mapping.

---

## 2. Automated Test Breakdown (`src/tests/domain.test.ts`)

1. **Test 01**: Seeded scale verified (`600` members, `8` plans, `18` trainers, `9` staff, `5` areas, `372` group sessions + `1` PT appointment, `>= 1,000` bookings).
2. **Test 02**: Membership checkout succeeds -> `ACTIVE` membership, `PAID` invoice, `SUCCEEDED` payment, `CreditBucket` (`8` credits), `ISSUE` ledger row.
3. **Test 03**: `ONLINE_DEMO_FAIL` payment fails -> `PENDING_PAYMENT` membership, zero buckets created.
4. **Test 04**: Booking disallowed discipline rejects with `DISCIPLINE_NOT_ALLOWED`.
5. **Test 05**: Booking with expired membership rejects with `MEMBERSHIP_EXPIRED`.
6. **Test 06**: Booking with `0` available credits rejects with `INSUFFICIENT_CREDITS`.
7. **Test 07 & 08**: Booking reserves `1` credit & binds specific Reformer machine; second booking for same session rejects with `DUPLICATE_BOOKING`.
8. **Test 09**: Pilates capacity caps at `7/8` while `eq_ref_08` is `UNDER_MAINTENANCE`; 8th booking rejects with `SESSION_FULL`.
9. **Test 10**: Overlapping trainer assignment rejects with `TRAINER_UNAVAILABLE`.
10. **Test 11**: Marking `eq_ref_01` `UNDER_MAINTENANCE` creates work order & impact cases; manager resolution (`CANCEL_EXCESS_BOOKINGS`) transitions case to `PARTIAL_CANCELLED` and restores credits.
11. **Test 12 & 13**: Timely cancel (`>4h`) yields `TIMELY_RESTORED` + waitlist offer; late cancel (`<4h` after `+360m` DemoClock jump) yields `LATE_FORFEITED`.
12. **Test 14 & 15**: Advancing `DemoClock` `+35m` expires pending `WaitlistOffer` (`EXPIRED`) and releases hold.
13. **Test 16**: First QR check-in creates `IN_FACILITY` visit; duplicate scan rejects with `DUPLICATE_CHECK_IN`.
14. **Test 17 & 18**: Marking `PRESENT` consumes `1` reserved credit; marking `NO_SHOW` forfeits `1` reserved credit.
15. **Test 19**: Publishing `PlanVersion` `v2` (`9` credits) leaves existing `v1` buckets (`8` credits) untouched; over-refund rejects with `REFUND_NOT_ALLOWED`.
16. **Test 20**: Trainer 1 cannot mark Trainer 6's session (`PERMISSION_DENIED`); unauthenticated user cannot create sessions (`PERMISSION_DENIED`).
17. **Test 21**: Membership freeze & resume extend validity window cleanly (`resumed.endsAt > endsBefore`) and `syncDemoClockToNow` aligns `demoClockIso` to real ICT (`+07:00`).
18. **Test 22**: All **24 executable demo scenarios (`DEMO-01..DEMO-24`)** execute sequentially on a single stateful gateway and assert live derived KPIs (`activeMembersCount > 500`, `netCollectedVnd > 0`).

---

## 3. Requirement Traceability Matrix (RTM)

| Req ID | Requirement / Capability | Implementing Module(s) | Route(s) | Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| **REQ-01** | Editorial Public Website, 8 Plans, 13 FAQs & 8 Policies | `HomePage.tsx`, `PublicPages.tsx`, `PublicLayout.tsx` | `/`, `/about`, `/disciplines`, `/pricing`, `/faq`, `/policies`, `/contact` | **Implemented & Build-Verified** |
| **REQ-02** | Vietnamese Default + EN/VI Switcher, Live ICT Clock & Compressor-Boosted WebAudio | `translations.ts`, `LiveClockBadge.tsx`, `soundEngine.ts`, `SoundLocaleBar.tsx` | Global (`vi` default + `en` toggle) | **Implemented & Build-Verified** |
| **REQ-03** | Public Trial Registration -> Shared CRM Lead | `TrialForm.tsx`, `serviceGateway.submitTrialLead` | `/`, `/trial`, `/reception/leads`, `/management/leads` | **Implemented & Test-Verified (`DEMO-01`)** |
| **REQ-04** | Lead Deduplication & Conversion to Member | `serviceGateway.convertLeadToMember`, `MembersAndCrmPages.tsx` | `/reception/leads`, `/management/leads` | **Implemented & Test-Verified (`DEMO-02`)** |
| **REQ-05** | Membership Plan Versioning (`v1 -> v2` Snapshot) | `serviceGateway.publishNewPlanVersion`, `PlansAndCatalogPages.tsx` | `/management/plans/:id` | **Implemented & Test-Verified (`Test 19`, `DEMO-16`)** |
| **REQ-06** | 3-Step Payment Checkout Gateway (VietQR, 3DS OTP, Cash POS) & Idempotency Guard | `CheckoutGatewayPanel.tsx`, `CheckoutPage.tsx`, `ReceptionPages.tsx`, `serviceGateway.purchaseMembership` | `/member/checkout`, `/reception/sales` | **Implemented & Test-Verified (`Test 02/03`, `DEMO-03/15/22`)** |
| **REQ-07** | Append-Only Entitlement Ledger, Freeze/Resume & Credit Reservation | `domains/entitlements/ledger.ts`, `MemberPages.tsx` | `/member/memberships/:id`, `/management/members/:id`, `/reception/members/:id` | **Implemented & Test-Verified (`Test 02/07/17/18/21`, `DEMO-19`)** |
| **REQ-08** | Booking Eligibility Engine & Multi-Plan Selection | `domains/bookings/specifications.ts`, `MemberClassDetailPage` | `/member/explore`, `/member/classes/:id` | **Implemented & Test-Verified (`Test 04/05/06/08`, `DEMO-05/09`)** |
| **REQ-09** | Room Buffer, Trainer Overlap & Availability Conflicts | `domains/scheduling/conflicts.ts`, `OperationsPages.tsx` | `/management/schedule`, `/management/sessions/:id` | **Implemented & Test-Verified (`Test 10`, `DEMO-10/20`)** |
| **REQ-10** | Machine-Capped Pilates Capacity (`7/8` with `REF-08` offline) | `conflicts.ts`, `seedData.ts`, `ThreeFacilityScene.tsx` | `/facility`, `/member/classes/:id`, `/management/equipment` | **Implemented & Test-Verified (`Test 09`, `DEMO-04/05`)** |
| **REQ-11** | Zero-Credit Waitlist & 30-Min Offer Expiry via DemoClock | `serviceGateway.ts`, `AdminPages.tsx` | `/member/waitlist`, `/management/waitlist`, `/admin` | **Implemented & Test-Verified (`Test 12-15`, `DEMO-06/07/08`)** |
| **REQ-12** | Timely (>4h) vs Late (<4h) Cancellation Policy | `serviceGateway.cancelBooking`, `MemberBookingsPage` | `/member/bookings`, `/management/bookings` | **Implemented & Test-Verified (`Test 12/13`, `DEMO-07`)** |
| **REQ-13** | 3D Three.js + 2D SVG Synchronized Facility Twin | `ThreeFacilityScene.tsx`, `FloorPlan2D.tsx`, `FacilitySpatialViewer.tsx` | `/facility`, `/management/facility` | **Implemented & Build-Verified** |
| **REQ-14** | Equipment Fault -> Reassign / Impact Resolution Case | `serviceGateway.setEquipmentMaintenance`, `OperationsPages.tsx` | `/management/equipment`, `/management/maintenance` | **Implemented & Test-Verified (`Test 11`, `DEMO-11/21`)** |
| **REQ-15** | Front-Desk QR Check-In (0 Class Credit) & Duplicate Guard | `serviceGateway.checkInMember`, `ReceptionPages.tsx`, `MemberPages.tsx` | `/member/check-in`, `/reception/check-in` | **Implemented & Test-Verified (`Test 16`, `DEMO-12`)** |
| **REQ-16** | Trainer Roster, Attendance (`PRESENT`/`NO_SHOW`), Scope Guard | `TrainerPages.tsx`, `domains/identity/rbac.ts` | `/trainer`, `/trainer/classes/:id` | **Implemented & Test-Verified (`Test 17/18/20`, `DEMO-13/14/17`)** |
| **REQ-17** | Distinct Finance Collection (`/finance/payments`) vs Refund Management (`/finance/refunds`) & CSV Export | `FinancePages.tsx`, `domains/reporting/analytics.ts` | `/finance`, `/finance/payments`, `/finance/refunds`, `/management/reports` | **Implemented & Test-Verified (`Test 19/22`, `DEMO-18/23/24`)** |
| **REQ-18** | Strict Per-Role Portal Isolation, DemoClock Sync-to-Now & 24-Scenario Runner | `AppRouter.tsx`, `AuthPages.tsx`, `WorkspaceLayout.tsx`, `AdminPages.tsx`, `scenarios.ts` | `/admin`, `/login`, `/management/settings` | **Implemented & Test-Verified (`Test 21/22`)** |
