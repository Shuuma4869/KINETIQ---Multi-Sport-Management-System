# KINETIQ — AUTHORITATIVE MEMBERSHIP & TIER POLICY MATRIX (SINGLE SOURCE OF TRUTH)

All landing pages, Membership Collection Coverflow, 3D Card Studio, Member Portal, Checkout Gateway, Reception POS, Management Workspace, and booking validators read directly from `src/domains/membership/tierDomain.ts` (`createDefaultMembershipIdentityCatalog`) and `src/mocks/fixtures/seedData.ts`.

---

## 1. Tier Entitlement & Privilege Matrix (`CORE → PRO → ELITE → APEX`)

| Tier Code | Collection | Rank | Qualifying Direct Plans | Multi-Contract Rule | Advance Booking Horizon | Renewal / Add-On Discount | Monthly Guest Passes | Fixed Freeze Policy | Fixed Cancellation Policy |
|---|---|---:|---|---|---|---|---:|---|---|
| **CORE** | Platinum Collection | `1` | `plan_gym_essential`, `plan_offpeak_morning`, `plan_dance_pass` | — | **`7` days** | `0%` | **`0` / mo** | Per active plan `allowFreeze` / `maxFreezeDays` (`0` on Off-Peak Morning, up to `14d` on Gym Essential) | Free credit release `>= 4h` before class start; late forfeit `< 4h`; blocked post-start (`FR-10.10`) |
| **PRO** | Platinum Collection | `2` | `plan_yoga_flex`, `plan_all_access` | — | **`10` days** | **`5%`** | **`1` / mo** | Up to `14–30` days per contract snapshot; pauses active bookings/waitlist | Free credit release `>= 4h` before start; late forfeit `< 4h`; blocked post-start |
| **ELITE** | Black Gold Collection | `3` | `plan_pilates_8`, `plan_pilates_pro_16` | — | **`14` days** | **`10%`** | **`2` / mo** | Up to `30` days with priority support; extends validity window on resume | Free credit release `>= 4h` before start; late forfeit `< 4h`; blocked post-start |
| **APEX** | Black Gold Collection | `4` | `plan_pt_10` | **`>= 2` concurrent `ACTIVE` contracts with `requiresMultiContractMinTierCode: 'ELITE'` (`rank >= 3`)** | **`21` days** | **`15%`** | **`4` / mo** | Flexible up to `30` days with dedicated Concierge coordination | Free credit release `>= 4h` before PT/class start; late forfeit `< 4h`; blocked post-start |

---

## 2. Commercial Plans Alignment (`seedData.ts` ↔ `tierDomain.ts`)

| Plan ID | Code | Commercial Name | Price (VND) | Duration | Discipline Scope | Aligned `bookingAdvanceDays` | Mapped Tier |
|---|---|---|---:|---:|---|---:|---|
| `plan_gym_essential` | `GYM-30` | Gym Essential 30 | `1,200,000` | `30d` | Gym Open Access (`∞`) | `7d` | `CORE` |
| `plan_offpeak_morning` | `OFFPEAK-30` | Off-Peak Morning 30 (`06:00–14:00`) | `890,000` | `30d` | Gym & Yoga Morning (`∞`, no freeze) | `7d` | `CORE` |
| `plan_dance_pass` | `DANCE-10` | Shuffle Dance Pass 10 | `1,650,000` | `60d` | Shuffle Dance (`10` credits) | `7d` | `CORE` |
| `plan_yoga_flex` | `YOGA-12` | Yoga Flex 12 | `1,800,000` | `60d` | Yoga (`12` credits) | `10d` | `PRO` |
| `plan_all_access` | `ALL-90` | All Access Studio 90 | `5,400,000` | `90d` | Gym (`∞`) + Yoga/Dance (`24` credits) | `10d` | `PRO` |
| `plan_pilates_8` | `PIL-8` | Pilates Reformer 8 | `3,600,000` | `60d` | Pilates Reformer (`8` credits) | `14d` | `ELITE` |
| `plan_pilates_pro_16` | `PIL-16` | Pilates Reformer Pro 16 | `6,400,000` | `90d` | Pilates Reformer (`16` credits) | `14d` | `ELITE` |
| `plan_pt_10` | `PT-10` | Personal Training 10 | `9,000,000` | `90d` | PT 1-on-1 (`10` credits) + Gym (`∞`) | `21d` | `APEX` |

---

## 3. Standing & Promotional Offer Guardrails
- **Standing Priority:** `SUSPENDED` (covers both `member.status !== 'ACTIVE'` and linked `account.status !== 'ACTIVE'`) > `FROZEN` (all active contracts frozen) > `EXPIRING_SOON` (`<= 14d` remaining) > `ACTIVE` > `EXPIRED` > `REGISTERED` (zero paid contracts).
- **Non-Stacking Discounts:** Tier renewal/add-on discounts and promotional campaigns never stack automatically; `evaluatePurchaseBenefitDiscount` enforces tier eligibility, plan scope, validity dates `[startsAt, endsAt)`, and `usageLimitPerMember`, snapshotting `originalAmountVnd`, `discountAmountVnd`, and `memberTierSnapshot` immutably onto the settled invoice.
