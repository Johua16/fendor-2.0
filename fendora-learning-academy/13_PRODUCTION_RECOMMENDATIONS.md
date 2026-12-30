# 13 — Production recommendations

> **Updated 18 Dec 2026:** lesson list, sizes and sequence are now in `16_FINAL_CURRICULUM_AND_RELEASE_READINESS.md`; design system in `17_…`; VFX/SFX in `18_…`; assets in `19_…`; Remotion in `20_…`; demo data in `21_…`. §1–§2 below are the earlier draft. §3–§8 still apply.

For the future video phase. **No video has been rendered and no voice-over script written** (out of scope for this audit). Lesson details are in `10_VIDEO_LEARNING_CURRICULUM.md` / `video-curriculum.json`.

## 1. Programme sizes

| Programme | Lessons | Total runtime (planned) | Of which "available" | Held for confirmation |
|---|---|---|---|---|
| A — Customers | 18 (A00–A17) | ≈ 48 min | 18 (A08 Paystack is live; A01/A11 need a light email check) | 0 |
| B — Vendors | 18 (B00–B17) | ≈ 57 min | 15 (+ B08 operational guidance) | B12 payouts, B16 logistics |
| C — Administrators (staff only) | 18 (C00–C17) | ≈ 65 min | 16 | C14 payouts centre, C15 logistics centre |
| **Total** | **54** | **≈ 2 h 50 min** | 50 | 4 |

## 2. Recommended production order

Ordered by business value and by how stable the screens are.

**Wave 1 — "Get the first gift delivered" (launch-critical, 10 lessons)**
A00 Welcome · A05 Prepare it as a gift · A07 Checkout · A08 Pay with Paystack · A09 Follow your order · B01 Apply as a vendor · B04 Create and publish a listing · B06 Respond to an availability request in time · B07 Paid order to ready for collection · C04 Verifying payments.
Why: these cover the core order loop (W04) end to end, from both sides, and the 60-minute vendor deadline that most often goes wrong.

**Wave 2 — "When things go wrong" (8)**
A12 Cancelling · A13 When something goes wrong · A14 Getting help · B14 Vendor troubleshooting · C05 Fulfilment · C06 Cancellations, returns and refunds · C07 Payment exceptions · C16 Admin playbook.

**Wave 3 — Growth and polish (remaining available lessons)**
Discovery (A02–A04), wishlist/alerts (A11), surprise gifts (A16), phone app (A17), store design (B03), promotions (B10, C12), sales dashboard (B11), moderation (C10), FAQs (A15, B15).

**Wave 4 — Only after founder switch-on**
B12, B16, C14, C15 (payouts and logistics). Re-audit those screens first; they will change when switched on.

Fix before filming Wave 1: the "reviewed before publication" product-page line and the "Fendor" spelling in error messages (both appear on screen).

## 3. Filming environment (safe demo-data recipe)

Never film on the live site with real customers, real vendors or real money.

1. Use a **local or preview** build of the release branch (previews keep `PUBLIC_CHECKOUT_ENABLED=false`).
2. Local recipe used in this audit: Postgres 16; `npm ci --ignore-scripts`; `npm run db:migrate` against a fresh database; `apps/web/.env.local` with a local `DATABASE_URL`, `APP_ORIGIN=http://localhost:3000`, a random `OUTBOX_KEY`, `PUBLIC_CHECKOUT_ENABLED=false`; optional `LOGISTICS_ENABLED=true` / `PAYOUT_LEDGER_ENABLED=true` for preview lessons only. `next dev` needs the shared DB pool cache disabled locally (do not commit that change).
3. Seed fictional data: accounts on `@demo.fendora.test` (e.g. Ada Admin, Bayo Admin, Bloom & Petal Abuja, Oven Fresh Bakes, Ngozi, Tunde), generated product images, Abuja delivery areas. The scripts used are described in `14_EVIDENCE_AND_SOURCE_REFERENCES.md` §5; they live outside the repo and should be turned into a committed `scripts/demo-seed` if filming starts.
4. Payment scenes: show the Paystack hand-off with **Paystack test mode keys on a preview environment**, or show the manual-bank path. Never film a live payment, a real card, a real bank account or a real Paystack dashboard.
5. Notifications and emails: run the notification producer once rather than real email delivery; capture in-app notifications only.
6. Before each take: clear the browser profile, set the light theme (or film both), hide the bookmarks bar, use 1440×900 desktop and 390×844 phone viewports at 2× scale.

## 4. Capture specifications

- Desktop 1920×1080 master (browser at 1440 px scaled), phone 1080×1920 (390 pt at 3×). 60 fps to match existing Remotion masters, or 30 fps for screen recordings.
- Cursor highlight, click ripples, zoom-ins on the field being filled.
- Burned-in captions + separate `.srt`. Plain English, short sentences (diaspora audience; second-language readers).
- Each lesson opens with programme colour bumper (A/B/C), ends with "Next lesson" card.
- Admin programme: watermark "Fendora staff only — do not share", host on a private, access-controlled location (not public YouTube). Do not show other admins' email addresses.

## 5. Motion-graphics opportunities

| Idea | Lessons | Notes |
|---|---|---|
| **Order journey ribbon**: 14 states as a path, current step glowing (from `diagrams/order-state-machine.mmd`) | A00, A09, B07, C03 | Reuse the app's own progress line style |
| **60-minute clocks**: vendor response clock and stock-hold clock side by side | A05, A07, B06, C16 | Core rule most people misunderstand |
| **Money-path diagram**: customer → Paystack → Fendora → (later) vendor; refunds back the same way | A08, A12, C04, C06, B12 | Stresses "never pay a vendor directly" |
| **Quote builder**: product subtotal − promo + packaging + delivery = total, numbers counting up | A07, B10 | Promo applies to products only |
| **Phone-number shield** in chat: digits dissolve as the block triggers | A04, B09 | Explains why numbers are blocked |
| **Two-person rule**: two keys turning together | C04, C06, C17 | SELF_REVIEW / FOUR_EYES |
| **Abuja map**: delivery areas lighting up with prices | A06, C11 | Use Abuja, not Lagos |
| **Gift box open** (existing three.js `GiftBox`) | A00, A16, B00 | Re-use from `fendora-beyond-borders` |
| **Store colour swap**: storefront re-tints as vendor picks a colour | B03 | Mirrors live feature |
| **Commission bar**: 10% to ₦100,000, 3% above, delivery/packaging 0% | B00, B12 | Only once payouts are confirmed for B12 |
| **Card → product morph** captured from the app itself | A02 | Already in the product (PR #80) |

## 6. Assets to procure before production

See `11_BRAND_AND_ASSET_INVENTORY.md` §7: logo pack, brand sheet, licensed music (replace AKAI), licensed narrator voice, owned demo photography, bumpers and lower-third templates, admin watermark, Remotion company licence check.

## 7. Keeping videos accurate

- Tag every lesson with the audited commit (`0cd7d51`) and re-check screens before each release; the UI changes often (≈10 PRs a week in December).
- Re-run the screenshot capture script against the new build and diff against `screenshots/` to spot changed screens.
- Keep feature statuses in `feature-inventory.json` as the single source; lessons reference features by ID.
- Prefer narration that describes *what to do and why* over exact button positions, so small layout changes don't force re-shoots.

## 8. Secure hosting for administrator videos (recommendation; nothing deployed)

Founder preference: an authenticated internal training portal with role-based access. Options, in order:

1. **A staff-only "Training" area inside the Fendora admin console** (route under `/admin`, visible only to the admin role), streaming videos from private object storage with short-lived signed URLs. Reuses Fendora's existing sign-in, roles and audit log, so access ends automatically when admin access is removed. Needs an engineering PR and founder approval; storage cost is small at this size but must be confirmed before building (no new billable infrastructure without approval).
2. **Interim:** a private, access-controlled shared drive folder (e.g. Google Drive restricted to named staff accounts, download disabled), with a watermark "STAFF ONLY" burned in.
3. **Not recommended:** unlisted YouTube/Vimeo links (anyone with the link can watch and share).

Customer and vendor lessons can be public (YouTube, Help centre embeds) once released; awaiting-release lessons stay in the internal folder.
