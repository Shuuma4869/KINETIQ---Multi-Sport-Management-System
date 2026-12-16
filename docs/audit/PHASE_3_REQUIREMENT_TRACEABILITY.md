# KINETIQ Phase 3 — Requirement Traceability Matrix

| Phase 3 Workstream | Core Modules | Automated Verification | Status |
| :--- | :--- | :--- | :---: |
| **Access Windows & Membership Rules** (`AUD-01..03`) | `types.ts`, `time.ts`, `specifications.ts`, `ledger.ts`, `seedData.ts` | `REG-01..REG-06`, `entitlement-ledger.test.ts` | Verified |
| **Atomic Reschedule & Waitlist Holds** (`AUD-04..09`) | `serviceGateway.ts`, `specifications.ts`, `MemberPages.tsx` | `REG-07..REG-12`, `booking-waitlist.test.ts`, `06-member-bookings-reschedule-1440.png` | Verified |
| **Scheduling, Recurrence, Impact & PT Slots** (`AUD-10..12`) | `conflicts.ts`, `serviceGateway.ts`, `OperationsPages.tsx`, `MemberPages.tsx` | `REG-13..REG-15`, `REG-40`, `07-member-pt-slots-1440.png`, `14-management-schedule-1920.png` | Verified |
| **Reception Zone Control & Explicit Arrival** (`AUD-13..14`) | `serviceGateway.ts`, `ReceptionPages.tsx` | `REG-16`, `REG-17`, `attendance-access.test.ts`, `08-reception-checkin-zones-1440.png` | Verified |
| **Attendance Settlement & Monotonic Clock** (`AUD-15..18`) | `serviceGateway.ts`, `TrainerPages.tsx`, `OperationsPages.tsx`, `AdminPages.tsx` | `REG-19..REG-23`, `10-trainer-workspace-1440.png`, `16-admin-console-1920.png` | Verified |
| **Maintenance Delta & Case Invariants** (`AUD-19..20`) | `serviceGateway.ts`, `OperationsPages.tsx` | `REG-24..REG-25`, `15-management-maintenance-1920.png` | Verified |
| **Checkout Idempotency & Refund Safety** (`AUD-21..24`) | `CheckoutGatewayPanel.tsx`, `serviceGateway.ts`, `FinancePages.tsx` | `REG-26..REG-28`, `finance-rbac-persistence.test.ts`, `11-finance-ledger-1440.png` | Verified |
| **CRM Transitions, Active-Account RBAC & Snapshots** (`AUD-25..27`, `33..35`) | `rbac.ts`, `RouteGuards.tsx`, `storage.ts`, `clientStore.ts`, `AdminPages.tsx` | `REG-18`, `REG-29..REG-31`, `test:browser` reload persistence | Verified |
| **Adaptive Display Scale, Solar Velocity & UI Polish** | `index.css`, `PublicLayout.tsx`, `MemberLayout.tsx`, `WorkspaceLayout.tsx`, `HomePage.tsx`, `ManagementDashboard.tsx` | `test:browser` across 13 viewports (`320px..3840px`), 20 screenshots | Verified |
| **Motion 2.0, Sound 2.0 & Shared 3D/2D Spatial** (`AUD-28..32`, `39`) | `presets.ts`, `soundEngine.ts`, `Primitives.tsx`, `spatialAnalytics.ts`, `ThreeFacilityScene.tsx`, `FloorPlan2D.tsx` | `REG-32..REG-37`, `03-spatial-3d-1440.png`, `04-spatial-2d-1440.png` | Verified (Audio auditioning UAT pending) |
| **Engineering Quality Tooling** | `package.json` (`eslint src`, `typecheck`, `test`, `build`, `test:browser`), `eslint.config.js`, `scripts/verify-browser.mjs` | Zero TS errors, zero ESLint errors/warnings, 68/68 Vitest, 36/36 Browser CDP assertions | Verified |
