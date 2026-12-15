# KINETIQ — Multi-Discipline Fitness & Studio Operations Platform (Solar Velocity Edition)

> **Software Analysis & Design Architecture Reference**  
> Stack: **React 19 · TypeScript · Vite · Tailwind CSS v4 · Zustand · Three.js · Recharts · Zod · Vitest**

---

## 1. Overview & Honest Simulation Boundary

**KINETIQ** is a frontend-first, microservices-ready multi-sport fitness & studio management web application covering **5 disciplines** (*Gym & Strength*, *Solar Vinyasa Yoga*, *Pilates Mat*, *Pilates Reformer*, and *Shuffle Dance*) across **5 training zones (~850 m²)**.

It unites:
- **Editorial Public Website**: 15-section athletic landing experience, live timetable with real-time Vietnam clock (`ICT`), searchable 13-item FAQ & 8-module Policies & SLA specs, 8 transparent membership plans, 3D/2D facility tour, and public trial lead funnel.
- **Member Portal (`/member/*`)**: Home overview with live clock, entitlement wallets & append-only ledger, machine-locked booking with eligibility specification checks, 3-step Checkout & Payment Gateway (`/member/checkout` supporting VietQR SVG, Visa/VNPAY + 3DS OTP `123456`, and receipt issuance), 1-on-1 PT appointments, 30-minute waitlist offers, QR check-in pass, and amplified Web Audio task cue test controls.
- **Strict Role-Isolated Operations Workspaces**:
  - **Reception Desk (`/reception/*` — `RECEPTIONIST`)**: QR & manual facility check-in (`0` class-credit deduction), searchable 600+ member lookup, lead CRM & deduplicated conversion, and full Counter POS Checkout (`/reception/sales` supporting Cash tender/change calculation, VietQR, and Card).
  - **Trainer Workspace (`/trainer/*` — `TRAINER`)**: Scope-guarded class roster, arrival vs present/no-show attendance marking, 1-on-1 PT schedule, and equipment issue reporting.
  - **Finance & Accounting (`/finance/*` — `ACCOUNTANT`)**: Distinct **Payments Collection Ledger** (`/finance/payments`) and **Refund Management Queue & Ledger** (`/finance/refunds`), paid/failed invoices, bounded partial/full refunds, and CSV financial export.
  - **Management Console (`/management/*` — `MANAGER`)**: Operations overview, conflict-free schedule builder & recurring series propagation, plan versioning (`v1 -> v2`), 3D/2D equipment maintenance & excess-booking impact resolution, 360° member CRM, and audit logs.
  - **System Admin & Demo Engine (`/admin/*` — `SYSTEM_ADMIN`)**: Real-time `ICT` wall clock + `DemoClock` with one-click Sync-to-Now, **24 categorized verification scenarios (`DEMO-01..DEMO-24`)** with direct role-switch deep links, staff RBAC matrix, and seed reset.

### Important Boundary Notice (Simulated Backend & Persistence)
- **Authentication, payment gateways, notifications, and multi-service messaging run in a deterministic client-side simulation (`KinetiqServiceGateway`)** backed by IndexedDB / `localStorage`.
- No real payment processor charges, email/SMS deliveries, external OAuth tokens, or deployed cloud microservices are executed by this standalone frontend build.
- Domain boundaries, DTO contracts, append-only entitlement ledgers, idempotent payment/attendance state transitions, RBAC enforcement, and optimistic record versioning are structured cleanly so each bounded context can be extracted into independent backend services (see [`/docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)).

---

## 2. Quick Start & Local Execution

### Prerequisites
- **Node.js** `>= 20.x` (tested on Node 22)
- **npm** `>= 10.x`

### Install & Run
```bash
# 1. Install dependencies
npm install

# 2. Start local development server (port 3000)
npm run dev
```

### Verification Commands
```bash
# TypeScript static type-checking
npm run typecheck

# Run full domain invariants & 24-scenario automated test suite (Vitest)
npm run test

# Lint check (TypeScript / ESLint validation)
npm run lint

# Build production static bundle
npm run build
```

---

## 3. Demo Accounts (`Password: KinetiqDemo#2026`)

| Role | Email | Password | Strict Portal Scope |
| :--- | :--- | :--- | :--- |
| **Member** | `member@kinetiq.demo` | `KinetiqDemo#2026` | `/member/*` — Hoàng Gia Linh (`mem_001`) holds *All Access* & *Pilates Reformer 8* |
| **Receptionist** | `reception@kinetiq.demo` | `KinetiqDemo#2026` | `/reception/*` — Front-desk QR check-in, Lead CRM conversion, Counter POS |
| **Trainer 1** | `trainer@kinetiq.demo` | `KinetiqDemo#2026` | `/trainer/*` — Lê Bảo Ngọc (`trn_01`) assigned to 08:00 & 18:00 Pilates sessions |
| **Trainer 2** | `trainer2@kinetiq.demo` | `KinetiqDemo#2026` | `/trainer/*` — Phạm Quốc Hưng (`trn_02`) Gym & 1-on-1 Strength appointments |
| **Accountant** | `finance@kinetiq.demo` | `KinetiqDemo#2026` | `/finance/*` — Distinct Payments Collection, Refund Queue & Ledger, CSV exports |
| **Manager** | `manager@kinetiq.demo` | `KinetiqDemo#2026` | `/management/*` — Full operations console, scheduling, plan versioning, maintenance |
| **System Admin** | `admin@kinetiq.demo` | `KinetiqDemo#2026` | `/admin/*` — DemoClock, 24 Scenario Runner, RBAC management, audit & seed reset |

> On `/login`, open the **Quick Demo Account Switcher** drawer to switch cleanly between roles with one click, or enter any credential above manually.

---

## 4. Authoritative Demonstration Scale

When seeded (`createSeedDatabase`), KINETIQ deterministically initializes:
- **600 Members** (`mem_001..mem_600` across active, expired, frozen, scheduled, and pending-payment states)
- **8 Membership Plans** across Unlimited, Fixed Credit, Hybrid, Off-Peak, and PT packages
- **18 Trainers** (`trn_01..trn_18`) and **9 Operations Staff**
- **5 Training Zones (~850 m²)** & **28 Tracked Equipment Assets** (`eq_ref_08` pre-marked `UNDER_MAINTENANCE` so Pilates Reformer effective capacity starts at `7/8`)
- **372 Group Class Sessions** across `[-18 .. +12]` days + active PT appointment (`373` total sessions)
- **1,080+ Seeded Bookings** reconciled with **CreditBuckets**, **CreditReservations**, append-only **EntitlementTransactions**, **Orders**, **Invoices**, **Payments**, and **Refunds**

---

## 5. Documentation Index

- [`/docs/PROJECT_SCOPE.md`](./docs/PROJECT_SCOPE.md) — Stakeholders, user roles, functional scope & out-of-scope boundaries
- [`/docs/BUSINESS_RULES.md`](./docs/BUSINESS_RULES.md) — Formal invariants (Entitlement Ledger, Machine-Capped Capacity, Waitlist, Conflicts, Finance, RBAC)
- [`/docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — Microservices bounded contexts, C4/Mermaid class, sequence, state machine & ERD diagrams
- [`/docs/API_CONTRACTS.md`](./docs/API_CONTRACTS.md) — Service gateway endpoints, input/output contracts & error codes
- [`/docs/DESIGN_SYSTEM.md`](./docs/DESIGN_SYSTEM.md) — Solar Velocity palette ratios, typography, WebGL spatial guidelines, tactile sound & motion tokens
- [`/docs/DEMO_GUIDE.md`](./docs/DEMO_GUIDE.md) — Step-by-step live walkthrough covering `DEMO-01` through `DEMO-24`
- [`/docs/TEST_REPORT.md`](./docs/TEST_REPORT.md) — Requirement Traceability Matrix & observed Vitest / TypeScript / Vite build results
- [`/docs/KNOWN_LIMITATIONS.md`](./docs/KNOWN_LIMITATIONS.md) — Honest architectural & simulation trade-offs
