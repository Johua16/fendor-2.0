# 16 — Final curriculum and release readiness

Version 2 (18 Dec 2026), replacing the 54-lesson draft in `10_VIDEO_LEARNING_CURRICULUM.md`. Built from the audit (commit `0cd7d51`), the live check and the founder's decisions in `15_FOUNDER_DECISIONS_AND_LIVE_CHECK.md`. Machine-readable: `video-curriculum-v2.json`, `release-readiness-matrix.csv`. Scripts and storyboards: `scripts/`.

## Release status

- **Ready to produce**: the feature is verified and on in production. Script, storyboard and filming can go ahead.
- **Ready after live check**: on in production, but one live check is needed before filming (listed per lesson).
- **Awaiting release**: prepare everything now; do **not** publish until the feature is operational and verified live.

## Totals

| Programme | Lessons | Runtime | Ready | Ready after check | Awaiting release |
|---|---|---|---|---|---|
| A. Fendora for Customers | 16 | 33 min | 13 | 2 | 1 |
| B. Fendora for Vendors | 16 | 31.5 min | 14 | 0 | 2 |
| C. Fendora for Administrators | 16 | 31.5 min | 13 | 0 | 3 |
| **Total** | **48** | **96 min** | 40 | 2 | 6 |

The draft had 54 lessons. Overlaps were merged (e.g. welcome + overview, workspace + settings, troubleshooting + FAQ, payments + exceptions) and three lessons were added for logistics handover (A16, B10, C15) because the founder asked for parcel preparation, pickup and handover to be taught. Six lessons are **awaiting release** (A16, B10, B14, C13, C14, C15): two more than the four in the draft, for the same reason.

## Production sequence

| Wave | Purpose | Lessons |
|---|---|---|
| 1 | The first gift delivered, end to end, from all three sides | A01, A02, A05, A06, A07, A08, A09, B01, B02, B05, B07, B08, C01, C04, C05 |
| 2 | When things go wrong, and support | A11, A12, A13, B09, B11, B15, C02, C06, C07, C09, C16 |
| 3 | Growth, polish and reference | A03, A04, A10, A14, A15, B03, B04, B06, B12, B13, B16, C03, C08, C10, C11, C12 |
| 4 | Awaiting release: prepare now, publish after live verification | A16, B10, B14, C13, C14, C15 |

Inside wave 1, film in story order: A01 → B01 → C01 → A05 → B07 → A06 → A07 → A08 → C05 → B08 → A09 → C04 → B02 → B05 → A02. The same demo order (Ngozi → Bloom & Bow → Mama Ifeoma) runs through every wave-1 lesson so cross-role scenes reuse one set of captures.

**Before any filming:** fix nothing in production for the video project, but agree with engineering that the product-page wording "Verified listing: reviewed before publication" and the "Fendor" spellings will be corrected, or crop them out. See `12_FEATURE_AVAILABILITY_AND_GAPS.md` §5.

## A. Fendora for Customers

Audience: Customers (diaspora senders and local buyers).

| # | Lesson | Min | Release | Wave | Cross-role |
|---|---|---|---|---|---|
| A01 | Welcome to Fendora: gifts home, confirmed before you pay | 3 | Ready to produce | 1 | yes |
| A02 | Create your account and verify your email | 2 | Ready after live check | 1 |  |
| A03 | Find the right gift: shop, search and vendor stores | 2 | Ready to produce | 3 |  |
| A04 | Read a product page, ask the vendor and save for later | 2 | Ready to produce | 3 |  |
| A05 | Prepare it as a gift and send your availability request | 2.5 | Ready to produce | 1 | yes |
| A06 | While the vendor checks: recipient, delivery and surprise options | 2.5 | Ready to produce | 1 |  |
| A07 | Your quote: packaging, delivery and promo codes | 2.5 | Ready to produce | 1 | yes |
| A08 | Pay securely with Paystack | 2 | Ready after live check | 1 |  |
| A09 | Follow your order: statuses, notifications and delivery updates | 2 | Ready to produce | 1 | yes |
| A10 | After delivery: rate and review your gift | 1 | Ready to produce | 3 |  |
| A11 | Change of plan: cancelling, returns and refunds | 2 | Ready to produce | 2 | yes |
| A12 | When something goes wrong | 2 | Ready to produce | 2 |  |
| A13 | Getting help and staying safe | 1.5 | Ready to produce | 2 |  |
| A14 | Fendora on your phone | 1 | Ready to produce | 3 |  |
| A15 | Customer quick answers | 3 | Ready to produce | 3 |  |
| A16 | Delivery day: rider handover and your recipient code | 2 | Awaiting release | 4 | yes |

### A01 · Welcome to Fendora: gifts home, confirmed before you pay
- **Objective:** Understand what Fendora does and the confirm-before-pay promise
- **By the end, the viewer can:** Explain the 5 stages: choose, vendor confirms, pay, Fendora delivers, review; Know that you never pay before the vendor confirms stock; Know Fendora delivers in Abuja at launch.
- **Prerequisites:** None · **Features:** C06, C12, C18, C19 · **Screens:** `/, /shop`
- **Demo data:** Ngozi (demo customer, London) sends Red Rose Celebration Bouquet (demo, ₦35,000 demo price) from Bloom & Bow Abuja (demo) to Mama Ifeoma (demo) in Wuse, Abuja
- **Release:** Ready to produce · **Replaces v1:** A00 · **Script:** [`scripts/A01.md`](scripts/A01.md)

### A02 · Create your account and verify your email
- **Objective:** Sign up, verify email and sign in safely
- **By the end, the viewer can:** Create a customer account; Verify email or resend the link; Reset a forgotten password.
- **Prerequisites:** A01 · **Features:** C02, C03, C04 · **Screens:** `/signup, /verify-email, /login, /forgot-password, /reset-password`
- **Demo data:** ngozi.customer@demo.fendora.test (fictional)
- **Release:** Ready after live check — Confirm verification email arrives on the live sender before filming the inbox shot (use a mocked inbox) · **Replaces v1:** A01 · **Script:** [`scripts/A02.md`](scripts/A02.md)

### A03 · Find the right gift: shop, search and vendor stores
- **Objective:** Browse, filter and search, and shop by vendor
- **By the end, the viewer can:** Use categories, price, rating and sort filters; Search for a product; Open a vendor store and read its story.
- **Prerequisites:** A01 · **Features:** C05, C06, C08, C09, C10, C11 · **Screens:** `/, /shop, /stores, /store/[slug]`
- **Demo data:** Demo catalogue (6 products, 2 stores)
- **Release:** Ready to produce · **Replaces v1:** A02, A03 · **Script:** [`scripts/A03.md`](scripts/A03.md)

### A04 · Read a product page, ask the vendor and save for later
- **Objective:** Judge a product properly before requesting it
- **By the end, the viewer can:** Read price, photos, details, availability and reviews; Ask the vendor a question safely; Save to wishlist and set a back-in-stock alert.
- **Prerequisites:** A03 · **Features:** C12, C14, C15, C16 · **Screens:** `/product/[slug], /messages, /saved`
- **Demo data:** Red Rose Celebration Bouquet (demo); Adire Silk Scarf (demo) shown out of stock
- **Release:** Ready to produce — Product page must not show "reviewed before publication" in shot: crop or use fixed build · **Replaces v1:** A04, A11 · **Script:** [`scripts/A04.md`](scripts/A04.md)

### A05 · Prepare it as a gift and send your availability request
- **Objective:** Turn a product into a gift request and send it to the vendor
- **By the end, the viewer can:** Choose "Prepare as a gift" and write a short message; Use the cart and send availability requests; Understand the 60-minute vendor response window.
- **Prerequisites:** A04 · **Features:** C13, C17, C18, C19 · **Screens:** `/product/[slug], /cart, /orders/new, /orders/[id]`
- **Demo data:** Ngozi (demo customer, London) sends Red Rose Celebration Bouquet (demo, ₦35,000 demo price) from Bloom & Bow Abuja (demo) to Mama Ifeoma (demo) in Wuse, Abuja
- **Release:** Ready to produce · **Replaces v1:** A05 · **Script:** [`scripts/A05.md`](scripts/A05.md)

### A06 · While the vendor checks: recipient, delivery and surprise options
- **Objective:** Give Fendora everything needed to deliver well
- **By the end, the viewer can:** Add recipient name, phone, full address and landmark; Choose standard, scheduled or surprise delivery; Know delivery timing is coordinated, not guaranteed.
- **Prerequisites:** A05 · **Features:** C20, C21, C22 · **Screens:** `/orders/[id]/delivery`
- **Demo data:** Recipient Mama Ifeoma (demo), 0800 000 0000 (fictional), Plot 5 Demo Close, Wuse
- **Release:** Ready to produce · **Replaces v1:** A06, A16 · **Script:** [`scripts/A06.md`](scripts/A06.md)

### A07 · Your quote: packaging, delivery and promo codes
- **Objective:** Calculate and accept the total with confidence
- **By the end, the viewer can:** See why the total = products − discount + packaging + delivery; Apply a promo code; Accept the quote within the 60-minute hold.
- **Prerequisites:** A06 · **Features:** C23, C37 · **Screens:** `/orders/[id]/checkout`
- **Demo data:** Demo price card: Gift wrap ₦2,000 · Delivery Wuse ₦5,000 (labelled "Demo prices"); promo BLOOM10 (demo)
- **Release:** Ready to produce — Price graphics must use the editable demo price card · **Replaces v1:** A07 · **Script:** [`scripts/A07.md`](scripts/A07.md)

### A08 · Pay securely with Paystack
- **Objective:** Pay safely and understand payment confirmation
- **By the end, the viewer can:** Pay through Paystack using the options Paystack shows you; Know only Fendora server verification confirms payment; Never pay a vendor directly or pay twice.
- **Prerequisites:** A07 · **Features:** C24 · **Screens:** `/orders/[id]/checkout → Paystack → /orders/[id]`
- **Demo data:** Paystack TEST mode on a preview build; never live
- **Release:** Ready after live check — Confirm public checkout is on (live customer check, no payment). Film Paystack only in test mode on a preview · **Replaces v1:** A08 · **Script:** [`scripts/A08.md`](scripts/A08.md)

### A09 · Follow your order: statuses, notifications and delivery updates
- **Objective:** Read every status and know what happens next
- **By the end, the viewer can:** Read the status steps on the order page; Use notifications and email updates; Know what "Out for delivery" and "Delivered" mean.
- **Prerequisites:** A08 · **Features:** C19, C30, C32, C41 · **Screens:** `/orders, /orders/[id], /notifications`
- **Demo data:** Demo orders in each state
- **Release:** Ready to produce · **Replaces v1:** A09 · **Script:** [`scripts/A09.md`](scripts/A09.md)

### A10 · After delivery: rate and review your gift
- **Objective:** Leave a helpful, fair review
- **By the end, the viewer can:** Rate 1–5 stars; Write and edit a review; Know reviews open only after delivery.
- **Prerequisites:** A09 · **Features:** C36 · **Screens:** `/orders/[id]`
- **Demo data:** Delivered demo order
- **Release:** Ready to produce · **Replaces v1:** A10 · **Script:** [`scripts/A10.md`](scripts/A10.md)

### A11 · Change of plan: cancelling, returns and refunds
- **Objective:** Cancel or ask for a return the right way
- **By the end, the viewer can:** Cancel before payment; Request cancellation before dispatch after paying; Request a return and understand how refunds are recorded.
- **Prerequisites:** A09 · **Features:** C28, C29, C35 · **Screens:** `/orders/[id], /orders/[id]/remedy`
- **Demo data:** Confirmed demo order
- **Release:** Ready to produce · **Replaces v1:** A12 · **Script:** [`scripts/A11.md`](scripts/A11.md)

### A12 · When something goes wrong
- **Objective:** Recover calmly from common problems
- **By the end, the viewer can:** Product unavailable; Hold expired before payment; Payment still pending or under review.
- **Prerequisites:** A09 · **Features:** C19, C24, C29 · **Screens:** `/orders/[id], /orders/[id]/checkout`
- **Demo data:** Unavailable and expired demo orders
- **Release:** Ready to produce · **Replaces v1:** A13 · **Script:** [`scripts/A12.md`](scripts/A12.md)

### A13 · Getting help and staying safe
- **Objective:** Get help fast and keep conversations safe
- **By the end, the viewer can:** Open a customer care case; Find policies; Know why phone numbers are blocked in chat and how to report.
- **Prerequisites:** A01 · **Features:** C33, C34, C35 · **Screens:** `/support, /help, /policies, /messages`
- **Demo data:** Demo support case
- **Release:** Ready to produce · **Replaces v1:** A14 · **Script:** [`scripts/A13.md`](scripts/A13.md)

### A14 · Fendora on your phone
- **Objective:** Install and use Fendora like an app
- **By the end, the viewer can:** Install from the browser; Use the bottom menu; Switch light and dark.
- **Prerequisites:** A01 · **Features:** C38, C39, C40 · **Screens:** `/ (phone)`
- **Demo data:** Phone mock-up
- **Release:** Ready to produce · **Replaces v1:** A17 · **Script:** [`scripts/A14.md`](scripts/A14.md)

### A15 · Customer quick answers
- **Objective:** Answer the 10 most common questions in under 4 minutes
- **By the end, the viewer can:** See 09_TROUBLESHOOTING_AND_FAQ §4.
- **Prerequisites:** A01 · **Features:** various · **Screens:** `various`
- **Demo data:** Mixed
- **Release:** Ready to produce · **Replaces v1:** A15 · **Script:** [`scripts/A15.md`](scripts/A15.md)

### A16 · Delivery day: rider handover and your recipient code
- **Objective:** Know how a courier delivery and handover work
- **By the end, the viewer can:** What the recipient should expect; How the 6-digit delivery code is used; What proof of delivery means.
- **Prerequisites:** A09 · **Features:** C31 · **Screens:** `/orders/[id]`
- **Demo data:** Demo shipment (partner-neutral)
- **Release:** Awaiting release — Logistics on, but 0 live shipments; zone mapping and terms v2 pending; first verified live shipment needed · **Replaces v1:** new · **Script:** [`scripts/A16.md`](scripts/A16.md)

## B. Fendora for Vendors

Audience: Approved and applying vendors.

| # | Lesson | Min | Release | Wave | Cross-role |
|---|---|---|---|---|---|
| B01 | Selling on Fendora: who does what | 2.5 | Ready to produce | 1 | yes |
| B02 | Apply to become a vendor | 2 | Ready to produce | 1 |  |
| B03 | Your vendor workspace and settings | 2 | Ready to produce | 3 |  |
| B04 | Make your store yours | 1.5 | Ready to produce | 3 |  |
| B05 | Create a listing customers can trust | 3 | Ready to produce | 1 |  |
| B06 | Manage listings: edit, pause, stock and take-downs | 1.5 | Ready to produce | 3 |  |
| B07 | Answer availability requests within 60 minutes | 2 | Ready to produce | 1 | yes |
| B08 | From paid order to ready for collection | 1.5 | Ready to produce | 1 | yes |
| B09 | Gift preparation and packaging standards | 1.5 | Ready to produce | 2 |  |
| B10 | Parcel checklist, pickup and rider handover | 2.5 | Awaiting release | 4 | yes |
| B11 | Talk to customers safely | 1.5 | Ready to produce | 2 | yes |
| B12 | Promo codes and flash sales | 1.5 | Ready to produce | 3 |  |
| B13 | Read your sales dashboard | 1 | Ready to produce | 3 |  |
| B14 | Getting paid: earnings, commission and payouts | 3 | Awaiting release | 4 | yes |
| B15 | Vendor troubleshooting and quick answers | 3.5 | Ready to produce | 2 |  |
| B16 | Staying in good standing | 1 | Ready to produce | 3 |  |

### B01 · Selling on Fendora: who does what
- **Objective:** Understand the vendor role and why the rules exist
- **By the end, the viewer can:** You: accurate listings, fast confirmation, careful preparation; Fendora: customer, payment, delivery; Commission in one sentence: 10% up to ₦100,000, 3% above.
- **Prerequisites:** None · **Features:** V01, V16 · **Screens:** `/welcome, /vendor`
- **Demo data:** Bloom & Bow Abuja (demo)
- **Release:** Ready to produce · **Replaces v1:** B00 · **Script:** [`scripts/B01.md`](scripts/B01.md)

### B02 · Apply to become a vendor
- **Objective:** Complete the 5-step application
- **By the end, the viewer can:** Meet the eligibility rules (Nigeria, 18+); Fill personal and business details; Know what happens after submitting.
- **Prerequisites:** B01 · **Features:** V01, V02 · **Screens:** `/signup, /vendor/onboarding`
- **Demo data:** Efe (demo applicant)
- **Release:** Ready to produce · **Replaces v1:** B01 · **Script:** [`scripts/B02.md`](scripts/B02.md)

### B03 · Your vendor workspace and settings
- **Objective:** Find your way around and set readiness details
- **By the end, the viewer can:** Tour the sidebar and Overview; Share your store link and QR code; Set phones, pickup address and verification document; open/close your store.
- **Prerequisites:** B02 · **Features:** V03, V21, V22, V27 · **Screens:** `/vendor, /vendor/settings`
- **Demo data:** Bloom & Bow Abuja (demo)
- **Release:** Ready to produce · **Replaces v1:** B02, B13 · **Script:** [`scripts/B03.md`](scripts/B03.md)

### B04 · Make your store yours
- **Objective:** Design a storefront that earns trust
- **By the end, the viewer can:** Upload logo and banner; Write headline, tagline and story truthfully; Pick a store colour.
- **Prerequisites:** B03 · **Features:** V04, C11 · **Screens:** `/vendor/store, /store/[slug]`
- **Demo data:** Bloom & Bow (demo) assets; tagline must not promise same-day delivery
- **Release:** Ready to produce · **Replaces v1:** B03 · **Script:** [`scripts/B04.md`](scripts/B04.md)

### B05 · Create a listing customers can trust
- **Objective:** Publish an accurate, attractive product
- **By the end, the viewer can:** Accurate title, description, category and price; Good photos (up to 8, first is the cover); Honest stock; personalisation explained in the description.
- **Prerequisites:** B03 · **Features:** V05, V06 · **Screens:** `/vendor/products/new`
- **Demo data:** Lavender Calm Candle Set (demo)
- **Release:** Ready to produce — Say "listed by an approved Fendora vendor", never "reviewed before publication" · **Replaces v1:** B04 · **Script:** [`scripts/B05.md`](scripts/B05.md)

### B06 · Manage listings: edit, pause, stock and take-downs
- **Objective:** Keep listings accurate over time
- **By the end, the viewer can:** Edit safely (reserved stock, new versions); Pause instead of deleting; Fix and republish a taken-down listing.
- **Prerequisites:** B05 · **Features:** V07, V08 · **Screens:** `/vendor/products`
- **Demo data:** Demo listings incl. one taken down
- **Release:** Ready to produce · **Replaces v1:** B05 · **Script:** [`scripts/B06.md`](scripts/B06.md)

### B07 · Answer availability requests within 60 minutes
- **Objective:** Confirm or decline correctly and on time
- **By the end, the viewer can:** Find the request and see what you are confirming; Confirm (reserves stock for 60 minutes) or decline; What happens if you are late or the hold expires.
- **Prerequisites:** B03 · **Features:** V09 · **Screens:** `/vendor/orders`
- **Demo data:** Ngozi (demo customer, London) sends Red Rose Celebration Bouquet (demo, ₦35,000 demo price) from Bloom & Bow Abuja (demo) to Mama Ifeoma (demo) in Wuse, Abuja
- **Release:** Ready to produce · **Replaces v1:** B06 · **Script:** [`scripts/B07.md`](scripts/B07.md)

### B08 · From paid order to ready for collection
- **Objective:** Prepare only verified paid orders and mark them ready
- **By the end, the viewer can:** Wait for "Payment is verified"; Start preparation; Mark ready for collection.
- **Prerequisites:** B07 · **Features:** V10 · **Screens:** `/vendor/orders`
- **Demo data:** Confirmed demo order
- **Release:** Ready to produce · **Replaces v1:** B07 · **Script:** [`scripts/B08.md`](scripts/B08.md)

### B09 · Gift preparation and packaging standards
- **Objective:** Prepare gifts that arrive perfect
- **By the end, the viewer can:** Inspect and match the order; Include the gift message exactly; Pack for an Abuja road trip.
- **Prerequisites:** B08 · **Features:** operational guidance · **Screens:** `/vendor/orders`
- **Demo data:** Demo bouquet + cake
- **Release:** Ready to produce — Operational guidance: say clearly these are Fendora standards, not system checks · **Replaces v1:** B08 · **Script:** [`scripts/B09.md`](scripts/B09.md)

### B10 · Parcel checklist, pickup and rider handover
- **Objective:** Prepare a parcel for a courier partner and hand it over correctly
- **By the end, the viewer can:** Complete the 8-step parcel checklist; Set your pickup area; Hand over only to an identified rider; keep evidence.
- **Prerequisites:** B08 · **Features:** V11, V12 · **Screens:** `/vendor/orders (Parcel checklist), /vendor/settings (Delivery pickup area)`
- **Demo data:** Demo shipment (partner-neutral) + partner card insert
- **Release:** Awaiting release — Logistics on but 0 live shipments; pickup origins unconfirmed; JAM-Forte terms v2 not published · **Replaces v1:** B16 · **Script:** [`scripts/B10.md`](scripts/B10.md)

### B11 · Talk to customers safely
- **Objective:** Use Messages well within the rules
- **By the end, the viewer can:** Quick replies; Prices and quantities are fine; phone numbers are blocked; Report abuse.
- **Prerequisites:** B03 · **Features:** V13 · **Screens:** `/vendor/messages`
- **Demo data:** Demo chat with Ngozi
- **Release:** Ready to produce · **Replaces v1:** B09 · **Script:** [`scripts/B11.md`](scripts/B11.md)

### B12 · Promo codes and flash sales
- **Objective:** Run promotions you can afford
- **By the end, the viewer can:** Create a flash sale; Create a promo code; Know who funds the discount.
- **Prerequisites:** B05 · **Features:** V20 · **Screens:** `/vendor/promotions`
- **Demo data:** BLOOM10 (demo)
- **Release:** Ready to produce · **Replaces v1:** B10 · **Script:** [`scripts/B12.md`](scripts/B12.md)

### B13 · Read your sales dashboard
- **Objective:** Understand sales numbers
- **By the end, the viewer can:** Pick a date range; Read top products and orders; Know sales = product price × quantity on verified payments.
- **Prerequisites:** B07 · **Features:** V15 · **Screens:** `/vendor/sales`
- **Demo data:** Demo sales data
- **Release:** Ready to produce · **Replaces v1:** B11 · **Script:** [`scripts/B13.md`](scripts/B13.md)

### B14 · Getting paid: earnings, commission and payouts
- **Objective:** Understand exactly when and how you are paid
- **By the end, the viewer can:** Accept the vendor agreement and add a bank account; Read earnings: sale, Fendora fee, you earn, status; Know payout is due 24 hours after verified delivery.
- **Prerequisites:** B08 · **Features:** V16, V17, V18 · **Screens:** `/vendor/payments, /vendor/settings`
- **Demo data:** Demo earnings in each state
- **Release:** Awaiting release — Paying vendors is off; release window set to 48 h (must be 24 h); provider arrangement unconfirmed. Setup part (agreement, bank) is live · **Replaces v1:** B12 · **Script:** [`scripts/B14.md`](scripts/B14.md)

### B15 · Vendor troubleshooting and quick answers
- **Objective:** Fix common problems yourself
- **By the end, the viewer can:** Image, stock and version errors; Expired holds and late responses; Payment review and blocked messages.
- **Prerequisites:** B07 · **Features:** various · **Screens:** `various`
- **Demo data:** Mixed
- **Release:** Ready to produce · **Replaces v1:** B14, B15 · **Script:** [`scripts/B15.md`](scripts/B15.md)

### B16 · Staying in good standing
- **Objective:** Avoid take-downs and suspension
- **By the end, the viewer can:** Close your store when away; Respond to take-down notes; What suspension means and how reinstatement works.
- **Prerequisites:** B06 · **Features:** V21, V26, A05 · **Screens:** `/vendor/settings, /vendor/products`
- **Demo data:** Demo notices
- **Release:** Ready to produce · **Replaces v1:** B17 · **Script:** [`scripts/B16.md`](scripts/B16.md)

## C. Fendora for Administrators

Audience: Authorised Fendora staff only. **Restricted: staff-only hosting.**

| # | Lesson | Min | Release | Wave | Cross-role |
|---|---|---|---|---|---|
| C01 | The operations console and safe operation | 3 | Ready to produce | 1 |  |
| C02 | Vendor applications and vendor accounts | 2 | Ready to produce | 2 | yes |
| C03 | Product oversight: pause and take down | 1.5 | Ready to produce | 3 | yes |
| C04 | Orders and finance: reading an order | 2 | Ready to produce | 1 |  |
| C05 | Payments: verification, exceptions and financial holds | 2.5 | Ready to produce | 1 | yes |
| C06 | Fulfilment: dispatch, delivery, failure and verification | 2 | Ready to produce | 2 | yes |
| C07 | Cancellations, returns and refunds | 2 | Ready to produce | 2 | yes |
| C08 | Live activity and the delivery board | 1 | Ready to produce | 3 |  |
| C09 | Customer support cases | 1 | Ready to produce | 2 | yes |
| C10 | Moderating reviews and reported chats | 1 | Ready to produce | 3 |  |
| C11 | Prices and promotions | 1.5 | Ready to produce | 3 |  |
| C12 | Operations and audit: uploads, email and health | 1 | Ready to produce | 3 |  |
| C13 | Vendor payouts centre | 2.5 | Awaiting release | 4 | yes |
| C14 | Logistics control centre: partners, bookings and handover | 3 | Awaiting release | 4 | yes |
| C15 | Logistics finance: charges, incidents and invoices | 2 | Awaiting release | 4 |  |
| C16 | Admin troubleshooting playbook | 3.5 | Ready to produce | 2 |  |

### C01 · The operations console and safe operation
- **Objective:** Navigate the console and respect privileged-action rules
- **By the end, the viewer can:** Tour Overview and priority queues; Understand two-person and four-eyes rules; Know which actions are irreversible.
- **Prerequisites:** Admin account · **Features:** A01, A19 · **Screens:** `/admin`
- **Demo data:** Ada Okafor (demo admin), Bayo Adeyemi (demo admin)
- **Release:** Ready to produce · **Replaces v1:** C00, C17 · **Script:** [`scripts/C01.md`](scripts/C01.md)

### C02 · Vendor applications and vendor accounts
- **Objective:** Review applications and manage vendor access
- **By the end, the viewer can:** Approve, request changes, reject with a note; Suspend and reinstate; Approve verification documents and bank accounts.
- **Prerequisites:** C01 · **Features:** A03, A04, A14, A17 · **Screens:** `/admin/vendors, /admin/operations, /admin/payouts`
- **Demo data:** Efe (demo applicant)
- **Release:** Ready to produce · **Replaces v1:** C01 · **Script:** [`scripts/C02.md`](scripts/C02.md)

### C03 · Product oversight: pause and take down
- **Objective:** Act on problem listings fairly
- **By the end, the viewer can:** Filter products; Pause or take down with a clear note; Know vendors self-publish.
- **Prerequisites:** C01 · **Features:** A05 · **Screens:** `/admin/products`
- **Demo data:** Demo listings
- **Release:** Ready to produce · **Replaces v1:** C02 · **Script:** [`scripts/C03.md`](scripts/C03.md)

### C04 · Orders and finance: reading an order
- **Objective:** Read any order and know the next action
- **By the end, the viewer can:** Order states and versions; Quotes and acceptance; Payment review panel.
- **Prerequisites:** C01 · **Features:** A06, A07 · **Screens:** `/admin/orders`
- **Demo data:** Demo orders in each state
- **Release:** Ready to produce · **Replaces v1:** C03 · **Script:** [`scripts/C04.md`](scripts/C04.md)

### C05 · Payments: verification, exceptions and financial holds
- **Objective:** Handle payment confirmation and problems safely
- **By the end, the viewer can:** How Paystack payments are verified automatically; Manual receipt record and second-admin verification; Resolve mismatches and financial holds.
- **Prerequisites:** C04 · **Features:** A07, A14, C24 · **Screens:** `/admin/orders, /admin/operations`
- **Demo data:** Demo held order
- **Release:** Ready to produce · **Replaces v1:** C04, C07 · **Script:** [`scripts/C05.md`](scripts/C05.md)

### C06 · Fulfilment: dispatch, delivery, failure and verification
- **Objective:** Move paid orders to verified delivery
- **By the end, the viewer can:** Record dispatch (operator + tracking reference); Record delivered with approved proof, or failed; Verify delivery as a second person.
- **Prerequisites:** C04 · **Features:** A08, A02 · **Screens:** `/admin/orders, /admin/operations, /admin/activity`
- **Demo data:** Demo order ready for dispatch
- **Release:** Ready to produce · **Replaces v1:** C05 · **Script:** [`scripts/C06.md`](scripts/C06.md)

### C07 · Cancellations, returns and refunds
- **Objective:** Decide remedies and record refunds correctly
- **By the end, the viewer can:** Approve or reject a remedy; Pay refund in Paystack/bank, then record it (second admin); Close the remedy with restock.
- **Prerequisites:** C05 · **Features:** A09, A10 · **Screens:** `/admin/orders`
- **Demo data:** Demo remedy request
- **Release:** Ready to produce — Never show the real Paystack dashboard; use a mock · **Replaces v1:** C06 · **Script:** [`scripts/C07.md`](scripts/C07.md)

### C08 · Live activity and the delivery board
- **Objective:** Keep the day moving
- **By the end, the viewer can:** Read the four metrics; Use the delivery board; Filter the activity feed.
- **Prerequisites:** C01 · **Features:** A02 · **Screens:** `/admin/activity`
- **Demo data:** Demo activity
- **Release:** Ready to produce · **Replaces v1:** C08 · **Script:** [`scripts/C08.md`](scripts/C08.md)

### C09 · Customer support cases
- **Objective:** Resolve customer cases well
- **By the end, the viewer can:** Reply vs internal note; Resolve; Escalate payment or delivery issues.
- **Prerequisites:** C01 · **Features:** A11 · **Screens:** `/admin/support`
- **Demo data:** Demo case
- **Release:** Ready to produce · **Replaces v1:** C09 · **Script:** [`scripts/C09.md`](scripts/C09.md)

### C10 · Moderating reviews and reported chats
- **Objective:** Moderate fairly and privately
- **By the end, the viewer can:** Take down / restore reviews with notes; Read only reported chats; Dismiss, close, reopen.
- **Prerequisites:** C01 · **Features:** A12, A13 · **Screens:** `/admin/reviews, /admin/messages`
- **Demo data:** Demo review + demo report
- **Release:** Ready to produce · **Replaces v1:** C10 · **Script:** [`scripts/C10.md`](scripts/C10.md)

### C11 · Prices and promotions
- **Objective:** Maintain packaging and delivery prices and run platform promotions
- **By the end, the viewer can:** Edit packaging and delivery area prices; Delivery areas without a price block checkout; Platform promo codes and flash sales.
- **Prerequisites:** C01 · **Features:** A15, A16 · **Screens:** `/admin/pricing, /admin/operations, /admin/promotions`
- **Demo data:** Demo price card: Gift wrap ₦2,000 · Delivery Wuse ₦5,000 (labelled "Demo prices")
- **Release:** Ready to produce — All prices on screen labelled demo · **Replaces v1:** C11, C12 · **Script:** [`scripts/C11.md`](scripts/C11.md)

### C12 · Operations and audit: uploads, email and health
- **Objective:** Keep the platform healthy
- **By the end, the viewer can:** Approve or reject secure uploads; Retry email exceptions; Read audit events and system health.
- **Prerequisites:** C01 · **Features:** A14, A22, A23 · **Screens:** `/admin/operations, /admin`
- **Demo data:** Demo uploads
- **Release:** Ready to produce · **Replaces v1:** C13 · **Script:** [`scripts/C12.md`](scripts/C12.md)

### C13 · Vendor payouts centre
- **Objective:** Run payouts safely once switched on
- **By the end, the viewer can:** Earnings states and holds; Verify bank accounts and delivery (four-eyes); Approve, pay manually and reconcile.
- **Prerequisites:** C06 · **Features:** A17 · **Screens:** `/admin/payouts`
- **Demo data:** Demo earnings
- **Release:** Awaiting release — Paying vendors off; release window 48 h must become 24 h; provider arrangement unconfirmed; first verified payout needed · **Replaces v1:** C14 · **Script:** [`scripts/C13.md`](scripts/C13.md)

### C14 · Logistics control centre: partners, bookings and handover
- **Objective:** Book, track and verify courier deliveries with any partner
- **By the end, the viewer can:** Partners, terms and rate cards (partner-agnostic); Open shipment, quote, booking acceptance, rider assignment; Collection evidence, delivery code/signature, verification.
- **Prerequisites:** C06 · **Features:** A18 · **Screens:** `/admin/logistics`
- **Demo data:** Demo shipment + JAM-Forte partner card
- **Release:** Awaiting release — Logistics on, 0 live shipments; zone mapping 0; terms v2 + rate card agreed status pending · **Replaces v1:** C15 · **Script:** [`scripts/C14.md`](scripts/C14.md)

### C15 · Logistics finance: charges, incidents and invoices
- **Objective:** Control delivery costs and claims
- **By the end, the viewer can:** Record and approve extra charges (waiting, cancellation); Open and settle incidents within deadlines; Reconcile daily partner invoices.
- **Prerequisites:** C14 · **Features:** A18 · **Screens:** `/admin/logistics (Invoices, Performance & margin)`
- **Demo data:** Demo invoice + demo waiting charge
- **Release:** Awaiting release — Same as C14; payment term in system 7 days vs signed 3 days; incident deadlines not modelled; no approved pass-through policy · **Replaces v1:** new · **Script:** [`scripts/C15.md`](scripts/C15.md)

### C16 · Admin troubleshooting playbook
- **Objective:** Resolve the 12 most common blocked actions
- **By the end, the viewer can:** SELF_REVIEW and FOUR_EYES; STALE_VERSION, mismatches, FUNDS_REMAIN; Who to escalate to.
- **Prerequisites:** C04 · **Features:** various · **Screens:** `various`
- **Demo data:** Mixed
- **Release:** Ready to produce · **Replaces v1:** C16 · **Script:** [`scripts/C16.md`](scripts/C16.md)
