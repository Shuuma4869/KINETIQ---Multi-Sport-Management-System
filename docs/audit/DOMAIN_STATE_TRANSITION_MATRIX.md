# KINETIQ — DOMAIN STATE TRANSITION MATRIX

All transitions below are enforced at the application/domain boundary (`src/domains/*`, `src/application/*`) regardless of UI caller.

---

## 1. Guest Pass Lifecycle (`GuestPassStatus`)

| Current State | Trigger / Condition | Next State | Guardrails & Atomic Side Effects |
|---|---|---|---|
| *(Created)* | `issueGuestPassCmd` with future `validFrom > now` | `UNACTIVATED` | Derived via `deriveEffectiveGuestPassStatus`; blocks check-in until `now >= validFrom` |
| *(Created)* | `issueGuestPassCmd` (Open Floor, `validFrom <= now`) | `ISSUED` | Checks sponsor standing + monthly allowance (`0/1/2/4`) |
| *(Created)* | `issueGuestPassCmd` (Group Class `sessionId`) | `RESERVED` | Allocates operational Reformer/equipment atomically; respects `configuredCapacity` |
| `ISSUED` | `redeemGuestPassCmd` (`usedCount + 1 < maxUses`) | `PARTIALLY_USED` | Enforces 14-point `evaluateGuestPassCheckInEligibility` (open-access zone, hours, closure, capacity) |
| `ISSUED` / `PARTIALLY_USED` | `redeemGuestPassCmd` (`usedCount + 1 === maxUses`) | `USED` | Blocks further redemption (`DUPLICATE_CHECK_IN`) |
| `RESERVED` | `redeemGuestPassCmd` (Class check-in) | `ARRIVED` | Re-validates operational equipment, arrival window, closure & capacity; 0 side effects on failure |
| `ARRIVED` | `markGuestPassAttendanceCmd` (`PRESENT`) | `COMPLETED` | Enforces `assertTrainerSessionScope` + attendance close window (`120m`) |
| `RESERVED` / `ARRIVED` | `markGuestPassAttendanceCmd` (`NO_SHOW`) or `advanceDemoClockCmd` | `NO_SHOW` | Releases allocated equipment & promotes waitlist if before end |
| `UNACTIVATED` / `ISSUED` / `RESERVED` | `nowMs >= parseMs(expiresAt)` | `EXPIRED` | Deterministic boundary `[validFrom, expiresAt)` across screens & DemoClock advances |
| `UNACTIVATED` / `ISSUED` / `RESERVED` | `cancelGuestPassCmd` | `CANCELLED` | Releases allocated equipment & restores monthly allowance |
| `UNACTIVATED` / `ISSUED` / `RESERVED` / `PARTIALLY_USED` | `revokeGuestPassCmd` (Staff) | `REVOKED` | Records `revokedAt`/`revokedReason`, releases allocated equipment, blocks future use |

---

## 2. Tier Consultation / Concierge Request (`TierServiceRequest.status`)

| Current State | Allowed Normal Transitions | Locked? | Audited Correction Path |
|---|---|---:|---|
| `REQUESTED` | `SCHEDULED`, `COMPLETED`, `CANCELLED` | No | — |
| `SCHEDULED` | `COMPLETED`, `CANCELLED` | No | — |
| `COMPLETED` | **NONE** (`updateTierServiceRequestCmd` rejects!) | **Yes (`lockedAt`)** | `amendTierServiceRequestCmd` (`MANAGE_TIERS_AND_CARDS`, mandatory `reason`, appends `amendments[]`, preserves original data) |
| `CANCELLED` | **NONE** (`updateTierServiceRequestCmd` rejects!) | **Yes (`lockedAt`)** | `amendTierServiceRequestCmd` (same audited reopen/note workflow) |

---

## 3. Trial Appointment Lifecycle (`TrialAppointment.status`)

| Current State | Allowed Normal Transitions | Guardrails |
|---|---|---|
| `SCHEDULED` | `ARRIVED`, `NO_SHOW`, `CANCELLED`, `RESCHEDULED` | `RESCHEDULED` creates linked replacement atomically; failed reschedule preserves old booking & equipment |
| `ARRIVED` | `COMPLETED` | Cannot jump `SCHEDULED → COMPLETED` directly; retains `historicalEquipmentId` even after release |
| `NO_SHOW` / `CANCELLED` / `COMPLETED` / `RESCHEDULED` | **NONE** (Terminal) | `correctTrialAttendanceCmd` (Manager only) requires reason, impact/resource revalidation & audit log |

---

## 4. Booking & Credit Reservation Lifecycle

| Current State | Trigger | Next Booking State | Credit Ledger Mutation (`avail + res + cons + forf + exp = issued + adj`) |
|---|---|---|---|
| *(None)* | `createBookingCmd` | `CONFIRMED` | `available -1`, `reserved +1` (`RESERVE`) + `allocatedEquipmentId` bound |
| `CONFIRMED` | `cancelBookingCmd` (`> cancellationDeadlineHours`) | `CANCELLED_TIMELY` | `reserved -1`, `available +1` (`RELEASE`) + FIFO waitlist promotion |
| `CONFIRMED` | `cancelBookingCmd` (`<= deadline`, `< startTime`) | `CANCELLED_LATE` | `reserved -1`, `forfeited +1` (`FORFEIT`) |
| `CONFIRMED` | Member `cancelBookingCmd` (`>= startTime`) | **REJECTED** | `FR-10.10`/`BR-16` post-start self-cancel blocked |
| `CONFIRMED` | `markBookingAttendanceCmd` (`PRESENT`) | `ATTENDED` | `reserved -1`, `consumed +1` (`CONSUME`), idempotent |
| `CONFIRMED` | `markBookingAttendanceCmd` (`NO_SHOW`, `>= start + 30m`) | `NO_SHOW` | `reserved -1`, `forfeited +1` (`FORFEIT`) |
| `CONFIRMED` | `markBookingAttendanceCmd` (`EXCUSED_ABSENCE`) | `EXCUSED_ABSENCE` | `reserved -1`, `available +1` (`RELEASE`) |
| `CONFIRMED` | `cancelSessionByCenterCmd` / Closure / Maintenance Excess | `CANCELLED_BY_CENTER` | `reserved -1`, `available +1` (`RELEASE`, 100% restored) |
