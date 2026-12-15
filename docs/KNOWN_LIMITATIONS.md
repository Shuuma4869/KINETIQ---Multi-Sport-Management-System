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
- **QR Hardware**: Reception check-in validates QR strings (`QR-KNTQ-XXXX`), member codes, and phone numbers via form input and quick-test tokens rather than hardware barcode guns or WebRTC camera stream decoding.
- **Automated Verification Scope**: All static checks (`tsc --noEmit`), 17 Vitest domain/scenario integration tests, and Vite production builds were executed and verified in Node/CLI; interactive visual layout and 3D WebGL viewport responsiveness were verified at the code and token level rather than via automated Playwright screenshot capture in this container.
