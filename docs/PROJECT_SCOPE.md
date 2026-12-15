# Project Scope — KINETIQ Multi-Discipline Fitness & Studio Operations Platform

## 1. Course & Problem Context
- **Course Domain**: Software Analysis & Design (*Phân tích và Thiết kế Phần mềm*).
- **Problem Statement**: Traditional gym software models either open-floor check-ins or single-studio class bookings. A multi-discipline athletic complex combining **open-floor Gym**, **exclusive Yoga/Dance studios**, **machine-constrained Pilates Reformer**, and **1-on-1 Personal Training** fails when built with naive counters or flat room flags:
  1. Checking into the front desk accidentally deducts group-class credits.
  2. Taking 1 Pilates Reformer offline leaves ghost slots sellable online.
  3. Changing a membership plan's credit count corrupts existing active contracts.
  4. Overlapping coaches, rooms, and cleaning buffers cause double-bookings.
  5. Waitlists silently reserve credits or leak capacity when offers expire.

KINETIQ solves these failure modes through **4 explicit bounded contexts**, an **append-only entitlement ledger**, **machine-bound effective capacity**, and a **real-time 3D/2D spatial facility twin**.

---

## 2. Actors & Roles (7-Role RBAC)

| Role | Primary Workspace | Core Responsibilities |
| :--- | :--- | :--- |
| **Public Visitor** | `/` (Editorial Public Funnel) | Browse 5 disciplines, live timetable, coaches, 3D/2D facility, transparent plans; submit trial registrations |
| **Member** | `/member/*` | Manage multi-plan wallets, book classes with machine allocation, accept/decline waitlist offers, manage 1-on-1 appointments, freeze/resume eligibility, use QR gate pass |
| **Receptionist** | `/reception/*` | Scan QR check-in passes, verify leads and convert with deduplication, sell memberships at front-desk POS, assist bookings |
| **Trainer** | `/trainer/*` | Inspect assigned schedule & PT appointments, mark arrival/present/no-show/excused attendance inside configured time windows, report equipment faults |
| **Accountant** | `/finance/*` | Reconcile paid/failed/refunded invoices, issue partial or full refunds capped by net collected funds, export revenue breakdowns |
| **Manager** | `/management/*` | Full cross-domain operations: member CRM, recurring series & conflict-checked scheduling, plan versioning, 3D/2D maintenance & excess-booking resolution, audit logs |
| **System Admin** | `/admin` | Inspect RBAC matrix, advance deterministic `DemoClock`, execute `DEMO-01..DEMO-18` verification scenarios, reset seeded state |

---

## 3. Bounded Contexts Covered
1. **Identity, People & CRM (`src/domains/identity/`)** — Accounts, RBAC capabilities & trainer/member data scopes, member profiles, trial leads, deduplicated lead-to-member conversion.
2. **Membership Plans, Orders & Entitlement Ledger (`src/domains/entitlements/`)** — Immutable `PlanVersion` snapshots, `CreditBucket` separation (`FIXED_CREDITS` vs `UNLIMITED`), `CreditReservation` hold lifecycle, append-only `EntitlementTransaction` history (`ISSUE`, `RESERVE`, `RELEASE`, `CONSUME`, `FORFEIT`, `ADJUST`, `EXPIRE`).
3. **Scheduling, Bookings, Spatial & Maintenance (`src/domains/scheduling/`, `src/domains/bookings/`)** — Recurring `ScheduleSeries`, exclusive-room & cleaning-buffer overlap engine, trainer qualification & availability windows, operational equipment cap, 30-min FIFO waitlist hold/offer promotion, maintenance work orders & excess-booking resolution cases.
4. **Billing, Facility Access & Reporting (`src/domains/reporting/`)** — Checkout-before-activation invariant, cash/transfer/demo gateway transactions, bounded refunds, facility QR visits, derived real-time KPIs & CSV export.

---

## 4. Explicit Out-of-Scope Boundaries (Academic Prototype)
- Real banking/card settlement webhooks (VNPay / MoMo / Stripe).
- Physical turnstile QR hardware SDK or native mobile push servers (APNs / FCM).
- Multi-branch franchise tenant switching (scoped to Flagship District 1, ~850 m², 5 training zones).
- Automated email/SMS SMTP gateways (simulated in UI notification centers).
