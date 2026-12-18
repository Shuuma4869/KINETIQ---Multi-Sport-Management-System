# Known Limitations & Production Readiness Disclaimer

To maintain strict academic transparency, this document records the boundaries of the current KINETIQ build.

---

## 1. Simulated Services vs. Production Microservices
- **Single-Browser State & Gateway**: `KinetiqServiceGateway` emulates four separate bounded contexts (*Identity/CRM*, *Membership/Entitlement*, *Scheduling/Booking/Facility*, and *Billing/Reporting*) inside an in-memory TypeScript gateway backed asynchronously by **IndexedDB / `localStorage`**.
- **No Network IPC / Distributed Broker**: Cross-service notifications, waitlist promotions, and maintenance impact updates execute synchronously within a cloned transaction draft rather than over HTTP/gRPC or a live Kafka/RabbitMQ broker.
- **No Multi-User Real-Time Server Sync**: Two separate browsers or incognito windows maintain independent client-side stores rather than synchronizing against a shared PostgreSQL/Redis cluster.

---

## 2. Simulated Authentication & Payment Processing
- **Authentication**: Demo login checks plaintext demo credentials (`KinetiqDemo#2026`) in seeded browser fixtures rather than issuing signed asymmetric JWTs, HTTP-only refresh cookies, bcrypt/argon2 hashes, or OAuth2/OIDC tokens.
- **Payments**: `ONLINE_DEMO_SUCCESS`, `ONLINE_DEMO_FAIL`, `CASH`, and `BANK_TRANSFER` simulate gateway outcomes locally without calling VNPay, MoMo, or Stripe APIs or handling external webhook signatures.

---

## 3. Hardware & Browser Verification Scope
- **QR & Card Hardware**: Reception check-in validates QR strings (`QR-KNTQ-XXXX`), digital card serials (`KNTQ-PL-...` / `KNTQ-BG-...`), Guest Pass codes (`GP-...`), member codes, and phone numbers via form input and quick-test tokens rather than hardware NFC/RFID readers, barcode guns, or WebRTC camera stream decoding.
- **Automated Verification Scope & Manual UAT Boundary**: TypeScript (`tsc --noEmit`), ESLint (`eslint src`), **104 Vitest domain/graphics regression assertions (`11/11 files`)**, Vite production build, **Blender 5.3.0 CLI export (`scripts/blender/build_kinetiq_dollhouse.py` -> 7 `.glb` assets + 3 Cycles reference renders)**, GitHub Actions CI workflow definition (`.github/workflows/frontend-verify.yml`), and Chrome Headless CDP multi-viewport assertions (`320..2560px` + `125%` zoom, `60/60` checks, Blender `.glb` runtime hydration `gltfHydrated=true` / `82,534` triangles, 3D Extruded Metal Card Studio `thickness=0.196` / `19` relief meshes / `4,844` triangles, zero console/page/network errors, `54` after screenshots under `docs/screenshots/phase-8/after/`) passed. Hardware GPU 60fps physical benchmarking (vs. headless ANGLE SwiftShader), physical speaker subjective auditioning for Web Audio cues, live NVDA/VoiceOver screen-reader speech audit, Group 10 FRS open decision resolution (`DEC-01..08`) & Change Register sign-off (`CR-P8-01..05`), and manual Owner Acceptance Testing (`docs/UAT_CHECKLIST.md`) remain explicitly open and pending human verification.
