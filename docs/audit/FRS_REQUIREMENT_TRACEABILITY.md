# KINETIQ — FRS & Specification Traceability Matrix

- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Branch:** `nguyen-trong-tuan/frontend-demo`
- **Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

---

## 1. Repository Source Inventory Check

A recursive workspace inspection (`Get-ChildItem -Recurse -Filter "*FRS*"`) at audit commit `9c5917a` confirmed that **no standalone Group 10 FRS markdown/Word/PDF file is committed in this repository**.

Therefore, traceability is anchored strictly against the **existing verified specification artifacts in `docs/`** and existing [`PHASE_3_REQUIREMENT_TRACEABILITY.md`](./PHASE_3_REQUIREMENT_TRACEABILITY.md), without fabricating unverified FRS requirement numbers from memory. External academic FRS IDs (if evaluated separately outside the repository) are marked `PENDING EXTERNAL FRS MAPPING`.

---

## 2. Authoritative Requirement Mapping (Observed Docs -> Domain -> UI -> Tests)

| Scope ID | Source Document Reference | Domain / Application Handler | Primary UI Surface | Verification Coverage |
| :--- | :--- | :--- | :--- | :--- |
| **REQ-IAM-01** | `PROJECT_SCOPE.md §2`, `BUSINESS_RULES.md BR-20` | `rbac.ts`, `assertCapability`, `updateAccountRole`, `updateAccountStatus` | `/management/staff`, `/admin/staff`, Workspace Router | `finance-rbac-persistence.test.ts`, `P4-05`, `P5-05` |
| **REQ-CRM-01** | `PROJECT_SCOPE.md §3.1`, `BUSINESS_RULES.md BR-19` | `submitTrialLead`, `scheduleTrialAppointment`, `rescheduleTrialAppointment`, `cancelTrialAppointment`, `markTrialAttendance`, `convertLeadToMember` | `/trial`, `/management/leads`, `/reception/leads` | `domain.test.ts`, `P4-03`, `P5-02` |
| **REQ-MEM-01** | `BUSINESS_RULES.md BR-01..06` | `createPlan`, `createPlanVersion`, `purchaseMembership`, `freezeMembership`, `resumeMembership`, `terminateMembership` | `/plans`, `/checkout/:planId`, `/member/memberships`, `/reception/sales`, `/management/plans` | `entitlement-ledger.test.ts`, `phase3-audit-regressions.test.ts (REG-01..04)` |
| **REQ-SCH-01** | `BUSINESS_RULES.md BR-07..11` | `checkScheduleConflicts`, `computeEffectiveSessionCapacity`, `createSession`, `createScheduleSeries`, `cancelSession`, `updateTrainer` | `/management/schedule`, `/trainer/schedule`, `/timetable` | `domain.test.ts`, `phase3-audit-regressions.test.ts (REG-12..18)` |
| **REQ-BKG-01** | `BUSINESS_RULES.md BR-07, BR-12..15` | `evaluateBookingEligibility`, `createBooking`, `rescheduleBooking`, `cancelBooking`, `bookPersonalTrainingAppointment`, `joinWaitlist`, `acceptWaitlistOffer`, `rejectWaitlistOffer` | `/member/classes`, `/member/bookings`, `/member/waitlist`, `/member/pt`, `/reception/bookings` | `booking-waitlist.test.ts`, `phase5-excellence.test.ts (P5-02, P5-04)` |
| **REQ-ACC-01** | `BUSINESS_RULES.md BR-16..17` | `evaluateFacilityAccessEligibility`, `checkInMember`, `enterZone`, `checkOutMember`, `markAttendance` | `/member/pass`, `/reception/check-in`, `/trainer/attendance`, `/management/attendance` | `attendance-access.test.ts`, `P5-01` |
| **REQ-FAC-01** | `BUSINESS_RULES.md BR-10..11`, `PROJECT_SCOPE.md §3.3` | `reportEquipmentIssue`, `resolveMaintenanceOrder`, `resolveMaintenanceImpactCase`, `createFacilityClosure`, `deleteFacilityClosure`, `computeSpatialAreaMetrics` | `/facility`, `/management/facility`, `/management/maintenance`, `/management/settings` | `domain.test.ts`, `P4-04`, `P5-03`, `SPATIAL_EXPERIENCE_VERIFICATION.md` |
| **REQ-FIN-01** | `BUSINESS_RULES.md BR-02, BR-18` | `processRefund`, `deriveFinancialSummary`, `exportFinanceCsv` | `/finance/*`, `/management/finance` | `finance-rbac-persistence.test.ts` |
| **REQ-CFG-01** | `API_CONTRACTS.md`, Phase 5 Audit §6.4–6.5 | `previewCenterSettingsImpact`, `updateCenterSettings`, `previewFacilityClosureImpact`, `createFacilityClosure` | `/management/settings`, `/admin/settings` | `CENTER_SETTINGS_VERIFICATION.md`, `P5-03` |
| **REQ-EXT-FRS** | Group 10 Word/PDF FRS *(not in repository)* | *Pending owner attachment* | *All Workspaces* | **PENDING EXTERNAL FRS MAPPING** *(Zero invented FRS items)* |
