# KINETIQ — Phase 8 Master Implementation Plan (`PRECISION, PRESTIGE & OPERATIONAL INTEGRITY`)

- **Project:** KINETIQ — Multi-Sport Management System (`Solar Velocity Edition`)
- **Author & Developer:** Nguyen Trong Tuan (Nguyễn Trọng Tuấn) · [github.com/Shuuma4869](https://github.com/Shuuma4869)
- **Working Branch:** `nguyen-trong-tuan/frontend-demo`
- **Baseline Commit:** `d9a92d0999b5051af62755237eb2ae5d34aa6680` (Verified Phase 7 Head)
- **Status:** **`ACTIVE FRONTEND DEVELOPMENT — OWNER UAT PENDING`**

---

## Stage Roadmap (`S0` .. `S12`)

| Stage | Scope & Work Package | Primary Finding IDs |
| :--- | :--- | :--- |
| `S0` | Workspace sync verification, baseline tests, Chromium `before/` capture, `D:\Blender\blender.exe` probe, `Nhom10_FRS_KINETIQ.docx` extraction & reference image analysis (`REF-01..REF-09`) | Baseline |
| `S1` | Canonical `src/domains/scheduling/allocation.ts` half-open `[start, end)` allocator + point-in-time closure boundary helper + unified Guest Pass check-in window & standing enforcement | `R7-01`, `R7-02` |
| `S2` | `FACILITY_VISIT` vs `SESSION_PASS` lifecycle + maintenance/closure/clock propagation + `guestPassesCount` spatial analytics parity + `linkedAccount` check + terminal `REVOKED` card guard + `TierAssignment` period closure + distinct `APEX` multi-contract safeguard + `AppliedDiscountSnapshot` + `TierServiceRequest` workflow + `phase8-integrity-and-prestige.test.ts` | `R7-03` .. `R7-11` |
| `S3` | Complete `N10-KINETIQ-FRS` 1:1 Traceability (`285` FRs, `BR-01..32`, `AC-01..18`, `DEC-01..08`), Phase 8 Change Register (`Chờ xử lý / Pending`), Minimal Essential UML Models & Phase 8 Plan/Findings checkpoints | `R7-23` |
| `S4` | Real Blender 5.3.0 Python pipeline (`scripts/blender/build_kinetiq_dollhouse.py`) driven by canonical meter export -> `.glb` runtime assets (`public/assets/spatial/glb/`) + Cycles/EEVEE inspection renders | `R7-12` |
| `S5` | `ThreeFacilityScene.tsx` `GLTFLoader` integration + preserved Layer-1 28-unit raycast picking + graceful procedural fallback + dynamic bbox framing + `PublicFacilityPage` sticky header scroll clearance | `R7-13`, `R7-20` |
| `S6` | Etched stainless platinum & obsidian brushed-gold PBR/GLSL refinements, restrained chip, original geometric apex crest, mirror-free backplate & responsive macro/flip framing in `CardStudio360` | `R7-14`, `R7-15` |
| `S7` | Unified Coverflow <-> Studio 360° visual parity, Member Identity Wallet & `TierServiceRequest` UI, Reception/Trainer Guest Pass class roster + attendance controls, and streamlined `/management/membership-identity` workflows | `R7-16`, `R7-17` |
| `S8` | Commercial customer-facing copy audit (zero `GLSL`/`SPECIMEN`/`ART_` leaks), Solar Velocity fidelity, `FilterBar` desktop alignment & `320..2560px` + `125%` zoom check | `R7-18`, `R7-19` |
| `S9` | Stateful behavioral Playwright/CDP verification in `scripts/verify-browser.mjs` (mutations, negative assertions, reload preservation, card angles, macro shots & viewports) | `R7-21` |
| `S10` | Visual inspection of `docs/screenshots/phase-8/after/` PNGs & regression polish | `R7-22` |
| `S11` | GitHub Actions CI workflow validation & full `typecheck`/`lint`/`test`/`build` verification | `R7-22` |
| `S12` | Full gate & documentation reconciliation (`42` Phase 6 + `64` Phase 7 + `24` Phase 8), clean work-package Git commits & verified push to `origin/nguyen-trong-tuan/frontend-demo` | `R7-24` |
