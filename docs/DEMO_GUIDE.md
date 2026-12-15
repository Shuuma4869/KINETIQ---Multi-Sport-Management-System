# Live Presentation & Verification Walkthrough — KINETIQ

This guide walks presenters step-by-step through all **24 verification scenarios (`DEMO-01..DEMO-24`)**. You can execute them **interactively inside each role's isolated portal** OR launch and verify any scenario directly from `/admin` (`admin@kinetiq.demo` / `KinetiqDemo#2026`), which provides categorized tabs, search, pagination, and one-click **"Switch Role & Open Page →"** deep links.

> **Tip**: Switch cleanly via `/login` -> *Quick Demo Account Switcher*. To restore the deterministic initial state before presenting, click **Reset Demo Data** on `/admin`.

---

## Part 1 — Public Acquisition & Realistic Checkout (`DEMO-01` .. `DEMO-03`)
1. **`DEMO-01` · Public Trial Lead Submission**:
   - Visit `/trial` (or trial form on `/`). Submit a new visitor (ensure Privacy Consent is checked).
   - Observe a `NEW` lead created in shared store + Reception alert notification triggered.
2. **`DEMO-02` · Reception Deduplicated Lead Conversion**:
   - Sign in as `reception@kinetiq.demo` -> `/reception/leads`.
   - Convert the trial lead. Attempt converting a duplicate phone/email lead to observe `DUPLICATE_CONTACT` guard + explicit link-to-existing option.
3. **`DEMO-03` · 3-Step Checkout Gateway & Bucket Issuance**:
   - Sign in as `member@kinetiq.demo` (`mem_001` Hoàng Gia Linh) -> `/member/checkout?plan=plan_pilates_8` (or `/reception/sales` Counter POS).
   - Step 1: Review immutable `PlanVersion`, VAT 8% summary, and Policy Snapshot -> **Proceed to Payment Gateway**.
   - Step 2: Pay via VietQR 24/7 or VNPAY Visa + 3DS OTP (`123456`).
   - Step 3: Observe `PAID` Invoice (`INV-2026-...`), `PaymentTransaction`, `CreditBucket` (`8` credits), and immutable `ISSUE` ledger transaction.

---

## Part 2 — Capacity, Waitlist & Time-Bound Cutoffs (`DEMO-04` .. `DEMO-08`)
4. **`DEMO-04` · Machine-Capped Pilates Capacity (`6/7` Available)**:
   - Open `/facility` or `/management/sessions/ses_pilates_demo04`.
   - Confirm `REF-08` (`eq_ref_08`) is `UNDER_MAINTENANCE`, capping the 18:00 Pilates Reformer class to `7` effective seats (`6` booked, `1` final Reformer left).
5. **`DEMO-05` · Reserve Last Reformer (`7/7`)**:
   - As `member@kinetiq.demo`, open `/member/classes/ses_pilates_demo04` -> reserve spot `#7`.
   - Confirm 1 credit shifts from `available` to `reserved` (`RESERVE` ledger entry) and a specific Reformer unit is bound.
6. **`DEMO-06` · Zero-Credit Waitlist Join**:
   - Add `mem_003` (Phạm Ngọc Anh) to waitlist for full class `ses_pilates_demo04`.
   - Confirm `mem_003`'s credit balance remains untouched (`0` credits reserved).
7. **`DEMO-07` · Timely Cancel (>4h) Restores Credit & Sends 30-Min Offer**:
   - At DemoClock `09:00` (>4h before `18:00`), cancel a confirmed booking on `ses_pilates_demo04`.
   - Confirm credit transitions `reserved -> available` (`RELEASE`), and `mem_003` receives a `PENDING` 30-minute `WaitlistOffer` + `BookingHold`.
8. **`DEMO-08` · DemoClock Offer Expiration**:
   - Open `/admin` -> click **+35m (Offer Expiry)** (or **Sync to Real Time**).
   - Confirm expired `WaitlistOffer` transitions to `EXPIRED`, `BookingHold` releases, and seat opens for the next FIFO candidate.

---

## Part 3 — Domain Rejection Rules, Scheduling & Maintenance (`DEMO-09` .. `DEMO-11`)
9. **`DEMO-09` · Expired Membership Blocked (`MEMBERSHIP_EXPIRED`)**:
   - Attempt booking `mem_002` (`EXPIRED` status) into `ses_pilates_demo04` -> blocked with localized `MEMBERSHIP_EXPIRED` error.
10. **`DEMO-10` · Overlapping Trainer Schedule Conflict (`TRAINER_UNAVAILABLE`)**:
    - As `manager@kinetiq.demo` on `/management/schedule`, try scheduling HLV Lê Bảo Ngọc (`trn_01`) at `18:00` in PT Bay (`area_pt`) while she teaches `ses_pilates_demo04` -> blocked with `TRAINER_UNAVAILABLE`.
11. **`DEMO-11` · Equipment Fault -> Auto-Reassign & Excess-Booking Impact Case**:
    - Open `/management/equipment` -> mark `eq_ref_01` (`REF-01`) `UNDER_MAINTENANCE`.
    - Inspect `/management/maintenance` & 3D Twin (`/management/facility`): `REF-01` switches to warning amber, work order opens, and excess bookings create a `MaintenanceImpactCase` (`PENDING_MANAGER_DECISION`).

---

## Part 4 — Check-In, Attendance, Checkout Failure & Plan Versioning (`DEMO-12` .. `DEMO-16`)
12. **`DEMO-12` · QR Check-In (`0` Class Credits Deducted) & Duplicate Guard**:
    - As `reception@kinetiq.demo` -> `/reception/check-in`.
    - Scan `QR-KNTQ-0001`: succeeds (`scanner.valid` audio cue, `0` class credits deducted). Scan again: rejected with `DUPLICATE_CHECK_IN` (`scanner.invalid`).
13. **`DEMO-13` · Trainer Marks `PRESENT` -> Single Credit Consume**:
    - As `trainer@kinetiq.demo` (`trn_01`) -> `/trainer/classes/ses_pilates_demo13` -> mark learner `PRESENT` (`CONSUME` ledger row).
14. **`DEMO-14` · Trainer Finalizes `NO_SHOW` (>30m Past Start) -> Credit Forfeit**:
    - Mark unresolved learner `NO_SHOW` -> `CreditReservation` settles as `FORFEITED` (`FORFEIT` ledger row).
15. **`DEMO-15` · Failed Checkout Keeps Membership Pending & Zero Credits**:
    - On `/member/checkout` (Visa/VNPAY **Simulate Card Decline** or VietQR **Simulate Declined**), confirm `FAILED` invoice is recorded while membership remains `PENDING_PAYMENT` with `0` credits issued.
16. **`DEMO-16` · Plan Version Bump Preserves Existing Member Contracts**:
    - Open `/management/plans/plan_pilates_8` -> publish `v2` (e.g., `9` credits / `2,650,000 VND`). Existing `v1` holders keep contracted `v1` `8`-credit buckets.

---

## Part 5 — RBAC Scope, Lifecycle, PT Booking, Finance & Recovery (`DEMO-17` .. `DEMO-24`)
17. **`DEMO-17` · Service-Boundary Trainer Isolation (`PERMISSION_DENIED`)**:
    - Trainer 1 (`trainer@kinetiq.demo`) attempts to mark attendance on Gym session `ses_gym_demo17` (assigned to Trainer 6 `trn_06`) -> blocked via `assertTrainerSessionScope`. Also verified at UI route boundaries (`Member` cannot open `/management/*`, `Reception` cannot open `/finance/*`, etc.).
18. **`DEMO-18` · Live Operational & Financial Reporting**:
    - Open `/finance` & `/management/reports` -> view gross collected, bounded refunds, net collected revenue, plan mix, and export CSV.
19. **`DEMO-19` · Freeze Membership & Auto-Release Upcoming Bookings**:
    - Open `/management/members/mem_001` -> freeze active membership -> status switches to `FROZEN` and future reserved bookings release cleanly back to bucket availability.
20. **`DEMO-20` · Resume Frozen Membership & Extend Validity**:
    - Resume the frozen membership after DemoClock advances -> status restores to `ACTIVE` and `endsAt` extends by the exact frozen duration.
21. **`DEMO-21` · Book 1-on-1 Personal Training Appointment (`/member/appointments`)**:
    - Member books a 60-minute 1-on-1 PT session (`srv_pt_60`) with HLV Phạm Quốc Hưng (`trn_02`) -> consumes/reserves 1 PT credit cleanly without trainer overlap.
22. **`DEMO-22` · Bounded Partial Refund & Net Revenue Recalculation (`/finance/refunds`)**:
    - Sign in as `finance@kinetiq.demo` -> open **Refund Management Queue** (`/finance/refunds`), approve a partial refund on an eligible payment -> observe Invoice `PARTIALLY_REFUNDED`, updated refundable cap, and live `netCollectedVnd` update.
23. **`DEMO-23` · Complete Equipment Maintenance & Restore 8/8 Capacity**:
    - On `/management/equipment`, restore `eq_ref_08` (`REF-08`) to `OPERATIONAL` -> open Pilates sessions automatically expand back from `7/8` to `8/8` stations.
24. **`DEMO-24` · Center Cancels Session & Restores 100% of Member Credits**:
    - On `/management/sessions/:id`, cancel a published session -> all confirmed member credits restore `100%` (`RELEASE`) and affected members receive cancellation alerts.
