# 21 — Screens and demonstration data

Everything filmed uses **fictional data on a local or preview build**, never production. This file is the demo-data "bible" and the capture list per lesson. Existing reference captures: `screenshots/` (182 images from the audit). Final captures are recorded as scripted video (see `18_…` §1).

## 1. Demo data bible

| Kind | Value (all fictional) | Notes |
|---|---|---|
| Customer 1 | **Ngozi Diaspora (demo)**, London — ngozi.customer@demo.fendora.test | Main storyline sender |
| Customer 2 | Tunde London (demo) — tunde.customer@demo.fendora.test | Second order / reviews |
| Recipient | **Mama Ifeoma (demo)**, Plot 5 Demo Close, Wuse, Abuja; phone 0800 000 0000 | Never a real address or number |
| Vendor 1 | **Bloom & Bow Abuja (demo)** — Chiamaka Eze (demo vendor); store colour #c2185b | **Change tagline** from "Same-day blooms (demo)" to "Fresh flowers, carefully prepared (demo)" — no delivery promises |
| Vendor 2 | Golden Oven Cakes (demo) — Dapo Bello (demo vendor) | Cakes, hampers, mugs |
| Applicant | Efe (demo applicant), not yet approved | B02, C02 |
| Admins | Ada Okafor (demo admin), Bayo Adeyemi (demo admin) | Two people for two-person rules |
| Products | Red Rose Celebration Bouquet ₦35,000 (was ₦40,000); Lavender Calm Candle Set ₦18,000; Adire Silk Scarf ₦25,000 (set to 0 stock for "out of stock"); Chocolate Celebration Cake ₦28,000; Abuja Family Hamper ₦65,000 (was ₦72,000); Personalised Name Mug ₦9,000 | All "demo prices" |
| Packaging | No packaging ₦0 · Gift wrap ₦2,000 · Premium gift box ₦4,500 | Placeholders, labelled demo |
| Delivery areas | Wuse ₦5,000 · Maitama ₦6,000 | Placeholders, labelled demo |
| Promo | BLOOM10 (10% off Bloom & Bow products, demo) | |
| Delivery partner (generic) | "Fendora delivery partner" — rider "Musa (demo rider)", ID ref DEMO-ID-001 | Partner-neutral for A/B |
| Partner card (staff only) | JAM-Forte terms from `15_…` Part 2 | C14, C15 only |
| Paystack | Test mode on a preview build; test cards from Paystack docs only | Never live |
| Order references | Whatever the demo build generates | Blur raw UUIDs in close-ups |

Rebuild recipe: `tools/demo-data/` scripts against a local build (credentials via `DEMO_PASSWORD`, `DEMO_DATABASE_URL`). Turn these into a committed `scripts/demo-seed` before production so any editor can reset the demo world in one command.

## 2. Captures still needed (not in the audit set)

| Capture | For | Why missing |
|---|---|---|
| Paystack test-mode checkout and return | A08 | No Paystack test keys in the audit environment |
| Live check that the checkout button is offered to a non-admin customer | A08 | Founder decision 4 (no payment) |
| `/support/[id]` case detail | A13, C09 | Not captured in the audit |
| Payouts "Bank accounts" tab | C02, C13 | Tab label includes a count; capture script needs fixing |
| Shipment detail with each state, rider assignment, delivery code entry | A16, B10, C14 | Needs an active provider + mapped zone on the demo build |
| Parcel checklist with photos uploaded | B10 | Same |
| Charges, incidents, invoice reconciliation with data | C15 | Same |
| Remedy approval, refund record, close remedy | A11, C07 | Not run in the audit (covered by tests) |
| Returned / refunded order states | A11, C07 | Same |
| Back-in-stock alert flow | A04 | No out-of-stock item in the audit data |
| Dark-theme variants | optional | Light theme only in the audit |
| Real verification email (mocked inbox) | A02 | Email not sent from the audit build |

## 3. Screens and demo data per lesson

| Lesson | Screens (routes) | Demo data | Release |
|---|---|---|---|
| A01 | `/, /shop` | Ngozi (demo customer, London) sends Red Rose Celebration Bouquet (demo, ₦35,000 demo price) from Bloom & Bow Abuja (demo) to Mama Ifeoma (demo) in Wuse, Abuja | Ready to produce |
| A02 | `/signup, /verify-email, /login, /forgot-password, /reset-password` | ngozi.customer@demo.fendora.test (fictional) | Ready after live check |
| A03 | `/, /shop, /stores, /store/[slug]` | Demo catalogue (6 products, 2 stores) | Ready to produce |
| A04 | `/product/[slug], /messages, /saved` | Red Rose Celebration Bouquet (demo); Adire Silk Scarf (demo) shown out of stock | Ready to produce |
| A05 | `/product/[slug], /cart, /orders/new, /orders/[id]` | Ngozi (demo customer, London) sends Red Rose Celebration Bouquet (demo, ₦35,000 demo price) from Bloom & Bow Abuja (demo) to Mama Ifeoma (demo) in Wuse, Abuja | Ready to produce |
| A06 | `/orders/[id]/delivery` | Recipient Mama Ifeoma (demo), 0800 000 0000 (fictional), Plot 5 Demo Close, Wuse | Ready to produce |
| A07 | `/orders/[id]/checkout` | Demo price card: Gift wrap ₦2,000 · Delivery Wuse ₦5,000 (labelled "Demo prices"); promo BLOOM10 (demo) | Ready to produce |
| A08 | `/orders/[id]/checkout → Paystack → /orders/[id]` | Paystack TEST mode on a preview build; never live | Ready after live check |
| A09 | `/orders, /orders/[id], /notifications` | Demo orders in each state | Ready to produce |
| A10 | `/orders/[id]` | Delivered demo order | Ready to produce |
| A11 | `/orders/[id], /orders/[id]/remedy` | Confirmed demo order | Ready to produce |
| A12 | `/orders/[id], /orders/[id]/checkout` | Unavailable and expired demo orders | Ready to produce |
| A13 | `/support, /help, /policies, /messages` | Demo support case | Ready to produce |
| A14 | `/ (phone)` | Phone mock-up | Ready to produce |
| A15 | `various` | Mixed | Ready to produce |
| A16 | `/orders/[id]` | Demo shipment (partner-neutral) | Awaiting release |
| B01 | `/welcome, /vendor` | Bloom & Bow Abuja (demo) | Ready to produce |
| B02 | `/signup, /vendor/onboarding` | Efe (demo applicant) | Ready to produce |
| B03 | `/vendor, /vendor/settings` | Bloom & Bow Abuja (demo) | Ready to produce |
| B04 | `/vendor/store, /store/[slug]` | Bloom & Bow (demo) assets; tagline must not promise same-day delivery | Ready to produce |
| B05 | `/vendor/products/new` | Lavender Calm Candle Set (demo) | Ready to produce |
| B06 | `/vendor/products` | Demo listings incl. one taken down | Ready to produce |
| B07 | `/vendor/orders` | Ngozi (demo customer, London) sends Red Rose Celebration Bouquet (demo, ₦35,000 demo price) from Bloom & Bow Abuja (demo) to Mama Ifeoma (demo) in Wuse, Abuja | Ready to produce |
| B08 | `/vendor/orders` | Confirmed demo order | Ready to produce |
| B09 | `/vendor/orders` | Demo bouquet + cake | Ready to produce |
| B10 | `/vendor/orders (Parcel checklist), /vendor/settings (Delivery pickup area)` | Demo shipment (partner-neutral) + partner card insert | Awaiting release |
| B11 | `/vendor/messages` | Demo chat with Ngozi | Ready to produce |
| B12 | `/vendor/promotions` | BLOOM10 (demo) | Ready to produce |
| B13 | `/vendor/sales` | Demo sales data | Ready to produce |
| B14 | `/vendor/payments, /vendor/settings` | Demo earnings in each state | Awaiting release |
| B15 | `various` | Mixed | Ready to produce |
| B16 | `/vendor/settings, /vendor/products` | Demo notices | Ready to produce |
| C01 | `/admin` | Ada Okafor (demo admin), Bayo Adeyemi (demo admin) | Ready to produce |
| C02 | `/admin/vendors, /admin/operations, /admin/payouts` | Efe (demo applicant) | Ready to produce |
| C03 | `/admin/products` | Demo listings | Ready to produce |
| C04 | `/admin/orders` | Demo orders in each state | Ready to produce |
| C05 | `/admin/orders, /admin/operations` | Demo held order | Ready to produce |
| C06 | `/admin/orders, /admin/operations, /admin/activity` | Demo order ready for dispatch | Ready to produce |
| C07 | `/admin/orders` | Demo remedy request | Ready to produce |
| C08 | `/admin/activity` | Demo activity | Ready to produce |
| C09 | `/admin/support` | Demo case | Ready to produce |
| C10 | `/admin/reviews, /admin/messages` | Demo review + demo report | Ready to produce |
| C11 | `/admin/pricing, /admin/operations, /admin/promotions` | Demo price card: Gift wrap ₦2,000 · Delivery Wuse ₦5,000 (labelled "Demo prices") | Ready to produce |
| C12 | `/admin/operations, /admin` | Demo uploads | Ready to produce |
| C13 | `/admin/payouts` | Demo earnings | Awaiting release |
| C14 | `/admin/logistics` | Demo shipment + JAM-Forte partner card | Awaiting release |
| C15 | `/admin/logistics (Invoices, Performance & margin)` | Demo invoice + demo waiting charge | Awaiting release |
| C16 | `various` | Mixed | Ready to produce |
