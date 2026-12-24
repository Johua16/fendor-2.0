# 10 — Video learning curriculum (proposal, superseded)

> **Superseded on 18 Dec 2026 by `16_FINAL_CURRICULUM_AND_RELEASE_READINESS.md` (48 lessons) and `scripts/`.** Kept for reference only.

54 proposed lessons in three programmes. No scripts are written and nothing is rendered in this phase. Availability is taken from the feature audit: lessons marked "Awaiting confirmation" must not be produced as customer-ready material until the feature is switched on and confirmed. Machine-readable copy: [video-curriculum.json](video-curriculum.json).

## Programme A — Fendora for Customers

18 lessons, about 48 minutes in total.

| ID | Level | Title | Minutes | Availability |
|---|---|---|---|---|
| A00 | Overview | Welcome to Fendora: gifting home, confirmed before you pay | 2.5 | Available |
| A01 | Beginner | Create your account and verify your email | 2 | Available (email step not runtime-verified in audit) |
| A02 | Beginner | Find the right gift: home, shop, filters and search | 3 | Available |
| A03 | Feature | Shop by vendor: stores and storefronts | 2 | Available |
| A04 | Feature | Read a product page and ask the vendor a question | 3 | Available |
| A05 | Workflow | Prepare it as a gift: message, cart and availability request | 3 | Available |
| A06 | Workflow | While the vendor checks: gift and recipient details | 4 | Available |
| A07 | Workflow | Checkout: calculate your total and accept the quote | 3 | Available |
| A08 | Workflow | Pay securely with Paystack | 2.5 | Available in production (record-reported; film on a test/staging setup, never a live charge) |
| A09 | Workflow | Follow your order: statuses, notifications and delivery tracking | 3 | Available |
| A10 | Workflow | After delivery: rate and review | 1.5 | Available |
| A11 | Feature | Save for later and back-in-stock alerts | 1.5 | Available (restock alert not exercised in audit) |
| A12 | Troubleshooting | Changed your mind? Cancelling before and after payment | 3 | Available |
| A13 | Troubleshooting | When something goes wrong: unavailable items, expired holds, payment problems, failed delivery | 4 | Available |
| A14 | Feature | Getting help: customer care cases and policies | 2 | Available |
| A15 | FAQ | Customer FAQ (10 quick answers) | 4 | Available |
| A16 | Best practice | Sending a perfect surprise gift | 2 | Available |
| A17 | Feature | Using Fendora on your phone: install the app, bottom menu, dark mode | 2 | Available |

### A00 · Welcome to Fendora: gifting home, confirmed before you pay

- **Level:** Overview
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Understand what Fendora does and why stock is confirmed before payment
- **Prerequisites:** None
- **Features covered:** C06,C08,C12,C18,C23,C24 (see 01)
- **Screens required:** S-P01,S-P05,S-C04 (see 05)
- **Demonstration scenario:** A Londoner sends roses to her mother in Wuse
- **Recommended duration:** 2.5 min
- **Narration topics:** Verified vendors; request → vendor confirms → quote → pay → delivery in Abuja; public beta
- **Important warnings:** Launch delivery area is Abuja only; do not promise delivery dates
- **Related lessons:** A01,A05
- **Feature availability:** Available
- **Motion graphics opportunities:** 3D phone with home page; animated order timeline; dotted world arc London → Abuja

### A01 · Create your account and verify your email

- **Level:** Beginner
- **Audience:** New customers
- **Learning objective:** Register, verify email and sign in
- **Prerequisites:** None
- **Features covered:** C01,C02,C03 (see 01)
- **Screens required:** S-P08,S-P11,S-P07 (see 05)
- **Demonstration scenario:** Ngozi signs up as a customer
- **Recommended duration:** 2 min
- **Narration topics:** Password rules (12+ chars), Terms tick, verification link, sign-in
- **Important warnings:** Emails can land in Spam; links expire
- **Related lessons:** A00,A15
- **Feature availability:** Available (email step not runtime-verified in audit)
- **Motion graphics opportunities:** Floating form fields, animated checkbox tick, envelope fly-in

### A02 · Find the right gift: home, shop, filters and search

- **Level:** Beginner
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Use categories, price bands, rating filter, sort and search
- **Prerequisites:** A01 optional
- **Features covered:** C06,C08,C09 (see 01)
- **Screens required:** S-P01,S-P02 (see 05)
- **Demonstration scenario:** Find a gift under ₦25,000 with 4★+
- **Recommended duration:** 3 min
- **Narration topics:** Category chips, price bands, sort options, search
- **Important warnings:** Newsletter box does not subscribe you (placeholder) — leave it out
- **Related lessons:** A03
- **Feature availability:** Available
- **Motion graphics opportunities:** Exploded filter panel, cards springing into a grid

### A03 · Shop by vendor: stores and storefronts

- **Level:** Feature
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Browse the vendor directory and a vendor’s store
- **Prerequisites:** A02
- **Features covered:** C10,C11 (see 01)
- **Screens required:** S-P03,S-P04 (see 05)
- **Demonstration scenario:** Visit Bloom & Bow’s store
- **Recommended duration:** 2 min
- **Narration topics:** Store banner, story, in-store search, reviews, how ordering works
- **Important warnings:** Verified tick on stores is NOT live yet (open PR)
- **Related lessons:** A04
- **Feature availability:** Available
- **Motion graphics opportunities:** Storefront entrance in vendor colour

### A04 · Read a product page and ask the vendor a question

- **Level:** Feature
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Interpret price, crossed-out price, reviews, vendor card; start a chat
- **Prerequisites:** A02
- **Features covered:** C12,C14,C33 (see 01)
- **Screens required:** S-P05,S-C09 (see 05)
- **Demonstration scenario:** Ask if a card can be added
- **Recommended duration:** 3 min
- **Narration topics:** Ask the vendor, quick replies, why phone numbers are blocked
- **Important warnings:** Never share phone numbers; all contact stays in Fendora
- **Related lessons:** A12
- **Feature availability:** Available
- **Motion graphics opportunities:** Signal pulse from customer phone to vendor phone

### A05 · Prepare it as a gift: message, cart and availability request

- **Level:** Workflow
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Use "Prepare as a gift", the cart and send availability requests
- **Prerequisites:** A04
- **Features covered:** C13,C17,C18 (see 01)
- **Screens required:** S-P05,S-P06,S-C02 (see 05)
- **Demonstration scenario:** Roses with "Happy birthday Mum"
- **Recommended duration:** 3 min
- **Narration topics:** Gift message preview, quantity (max 10), cart is per device, one request per product, no payment yet
- **Important warnings:** Cart lives in this browser only
- **Related lessons:** A06
- **Feature availability:** Available
- **Motion graphics opportunities:** Gift card typing animation; cart → request split animation

### A06 · While the vendor checks: gift and recipient details

- **Level:** Workflow
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Save recipient, address, delivery area, mode (standard/scheduled/surprise)
- **Prerequisites:** A05
- **Features covered:** C20,C21,C22 (see 01)
- **Screens required:** S-C04,S-C05 (see 05)
- **Demonstration scenario:** Surprise delivery for Mum
- **Recommended duration:** 4 min
- **Narration topics:** What the vendor can and cannot see; surprise means the rider calls you; details lock after payment
- **Important warnings:** No guaranteed delivery date; vendor has 60 minutes to respond
- **Related lessons:** A07
- **Feature availability:** Available
- **Motion graphics opportunities:** Privacy shield over recipient card; map pin in Abuja zone

### A07 · Checkout: calculate your total and accept the quote

- **Level:** Workflow
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Choose packaging, apply a promo code, accept the exact total
- **Prerequisites:** A06
- **Features covered:** C23,C37 (see 01)
- **Screens required:** S-C06 (see 05)
- **Demonstration scenario:** Gift wrap + promo code
- **Recommended duration:** 3 min
- **Narration topics:** Total = product − promo + packaging + delivery area; new quote needs new acceptance
- **Important warnings:** Accepting is not paying; the stock hold lasts 60 minutes
- **Related lessons:** A08
- **Feature availability:** Available
- **Motion graphics opportunities:** Receipt lines stacking with kinetic numbers

### A08 · Pay securely with Paystack

- **Level:** Workflow
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Pay and understand confirmation
- **Prerequisites:** A07
- **Features covered:** C24 (see 01)
- **Screens required:** S-C06 (see 05)
- **Demonstration scenario:** Pay ₦33,000
- **Recommended duration:** 2.5 min
- **Narration topics:** Redirect to Paystack, server verification, "a redirect or screenshot is not confirmation"
- **Important warnings:** Never pay a vendor directly; if Paystack says pending, do not pay again
- **Related lessons:** A09,A13
- **Feature availability:** Available in production (record-reported; film on a test/staging setup, never a live charge)
- **Motion graphics opportunities:** Payment confirmation sequence: lock → check → confirmed badge

### A09 · Follow your order: statuses, notifications and delivery tracking

- **Level:** Workflow
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Read every customer-facing status and where updates appear
- **Prerequisites:** A08
- **Features covered:** C19,C30,C32 (see 01)
- **Screens required:** S-C04,S-C05,S-C08 (see 05)
- **Demonstration scenario:** Track the cake order
- **Recommended duration:** 3 min
- **Narration topics:** Status map, notifications + email, refresh button
- **Important warnings:** Text/WhatsApp updates are not available yet
- **Related lessons:** A10
- **Feature availability:** Available
- **Motion graphics opportunities:** Animated order timeline with status morphs

### A10 · After delivery: rate and review

- **Level:** Workflow
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Leave and edit a review
- **Prerequisites:** A09
- **Features covered:** C36 (see 01)
- **Screens required:** S-C04 (see 05)
- **Demonstration scenario:** 5★ for the roses
- **Recommended duration:** 1.5 min
- **Narration topics:** Only delivered orders can be rated
- **Important warnings:** Reviews can be removed by Fendora moderators
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** Stars filling with sparkle

### A11 · Save for later and back-in-stock alerts

- **Level:** Feature
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Use Saved and Notify me
- **Prerequisites:** A02
- **Features covered:** C15,C16 (see 01)
- **Screens required:** S-C12,S-P05 (see 05)
- **Demonstration scenario:** Save the hamper
- **Recommended duration:** 1.5 min
- **Narration topics:** Wishlist limit 200; alert only for out-of-stock
- **Important warnings:** —
- **Related lessons:** A02
- **Feature availability:** Available (restock alert not exercised in audit)
- **Motion graphics opportunities:** Heart burst

### A12 · Changed your mind? Cancelling before and after payment

- **Level:** Troubleshooting
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Cancel a request, or ask for a cancellation/return review
- **Prerequisites:** A09
- **Features covered:** C28,C29 (see 01)
- **Screens required:** S-C04,S-C07 (see 05)
- **Demonstration scenario:** Cancel unpaid candle; request review for paid roses
- **Recommended duration:** 3 min
- **Narration topics:** Free cancel before payment; paid orders need Fendora review; refunds recorded after money moves
- **Important warnings:** No automatic refund; cancellation only before dispatch
- **Related lessons:** A13
- **Feature availability:** Available
- **Motion graphics opportunities:** Split path diagram: before vs after payment

### A13 · When something goes wrong: unavailable items, expired holds, payment problems, failed delivery

- **Level:** Troubleshooting
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Know the exact next step for each problem
- **Prerequisites:** A09
- **Features covered:** C19,C24,C34 (see 01)
- **Screens required:** S-C04,S-C10 (see 05)
- **Demonstration scenario:** Four short scenarios
- **Recommended duration:** 4 min
- **Narration topics:** Unavailable → choose another; hold expired → vendor reconfirms; pending payment → do not pay twice; failed delivery → Fendora coordinates
- **Important warnings:** Do not invent fixes
- **Related lessons:** A14
- **Feature availability:** Available
- **Motion graphics opportunities:** Error → resolution card flips

### A14 · Getting help: customer care cases and policies

- **Level:** Feature
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Open a support case and find policies
- **Prerequisites:** A01
- **Features covered:** C34,C35 (see 01)
- **Screens required:** S-C10,S-P14,S-P17 (see 05)
- **Demonstration scenario:** Ask about delivery time
- **Recommended duration:** 2 min
- **Narration topics:** Support form, related order, help centre, refund policy
- **Important warnings:** Support email officialfendora@gmail.com (footer)
- **Related lessons:** A12
- **Feature availability:** Available
- **Motion graphics opportunities:** Floating help cards

### A15 · Customer FAQ (10 quick answers)

- **Level:** FAQ
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Answer common questions
- **Prerequisites:** None
- **Features covered:** C01,C04,C17,C23,C24,C29 (see 01)
- **Screens required:** various (see 05)
- **Demonstration scenario:** Rapid-fire Q&A
- **Recommended duration:** 4 min
- **Narration topics:** Password reset, cart per device, why confirm stock, fees, delivery area, refunds
- **Important warnings:** Keep claims to what exists
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** Kinetic typography Q&A

### A16 · Sending a perfect surprise gift

- **Level:** Best practice
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Plan a surprise delivery well
- **Prerequisites:** A06
- **Features covered:** C22,C13 (see 01)
- **Screens required:** S-C05 (see 05)
- **Demonstration scenario:** Birthday surprise
- **Recommended duration:** 2 min
- **Narration topics:** Landmark, sender phone, timing, gift message tone
- **Important warnings:** Rider calls the sender, not the recipient
- **Related lessons:** A06
- **Feature availability:** Available
- **Motion graphics opportunities:** Gift box opening

### A17 · Using Fendora on your phone: install the app, bottom menu, dark mode

- **Level:** Feature
- **Audience:** Diaspora customers sending gifts to Abuja
- **Learning objective:** Install the PWA and use phone navigation
- **Prerequisites:** None
- **Features covered:** C38,C39,C40 (see 01)
- **Screens required:** S-P01 (see 05)
- **Demonstration scenario:** Add to home screen
- **Recommended duration:** 2 min
- **Narration topics:** Install banner, bottom menu, theme switch
- **Important warnings:** —
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** 3D phone rotation, theme wipe

## Programme B — Fendora for Vendors

18 lessons, about 58 minutes in total.

| ID | Level | Title | Minutes | Availability |
|---|---|---|---|---|
| B00 | Overview | Selling on Fendora: how vendors win diaspora gifting orders | 3 | Available |
| B01 | Beginner | Apply to become a vendor (5-step application) | 4 | Available |
| B02 | Beginner | After approval: your vendor workspace tour | 3 | Available |
| B03 | Feature | Make your store yours: logo, banner, story and colour | 3 | Available |
| B04 | Feature | Create and publish a product listing | 5 | Available |
| B05 | Feature | Edit, pause and manage stock | 3 | Available |
| B06 | Workflow | Respond to an availability request in time | 3 | Available |
| B07 | Workflow | From paid order to ready for collection | 3 | Available |
| B08 | Best practice | Preparation and packaging best practice (operational, not system-enforced) | 3 | Operational guidance (not enforced in code) |
| B09 | Feature | Talk to customers safely: messages and quick replies | 2.5 | Available |
| B10 | Feature | Run promo codes and flash sales | 3 | Available |
| B11 | Feature | Read your sales dashboard | 2.5 | Available |
| B12 | Feature | How you get paid: commission, earnings and bank account | 4 | Awaiting confirmation (flagged off) |
| B13 | Feature | Settings: taking orders, readiness details and documents | 2.5 | Available |
| B14 | Troubleshooting | Vendor troubleshooting: expired holds, product changed, payment review, delivery failed | 4 | Available |
| B15 | FAQ | Vendor FAQ | 4 | Available |
| B16 | Feature | Logistics parcel checklist and pickup area (preview) | 3 | Awaiting confirmation (flagged off) |
| B17 | Advanced | Suspension, take-downs and staying in good standing | 2 | Available |

### B00 · Selling on Fendora: how vendors win diaspora gifting orders

- **Level:** Overview
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Understand Fendora’s model and the vendor’s responsibilities
- **Prerequisites:** None
- **Features covered:** V01,V05,V09,V10,V16 (see 01)
- **Screens required:** S-V02,S-V07 (see 05)
- **Demonstration scenario:** A florist’s first order
- **Recommended duration:** 3 min
- **Narration topics:** Fendora handles customer, payment and delivery; vendor confirms stock and prepares
- **Important warnings:** Vendors never receive customer contact or payment details
- **Related lessons:** B01
- **Feature availability:** Available
- **Motion graphics opportunities:** Customer-to-vendor signal transmission

### B01 · Apply to become a vendor (5-step application)

- **Level:** Beginner
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Complete the application correctly
- **Prerequisites:** None
- **Features covered:** V01,V02 (see 01)
- **Screens required:** S-P08,S-V01 (see 05)
- **Demonstration scenario:** Bloom & Bow applies
- **Recommended duration:** 4 min
- **Narration topics:** Nigeria only, 18+, Nigerian phone, registration number, agreement
- **Important warnings:** Inaccurate details delay approval
- **Related lessons:** B02
- **Feature availability:** Available
- **Motion graphics opportunities:** Stepper progress, form fields assembling

### B02 · After approval: your vendor workspace tour

- **Level:** Beginner
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Navigate every sidebar section
- **Prerequisites:** B01
- **Features covered:** V03 (see 01)
- **Screens required:** S-V02 (see 05)
- **Demonstration scenario:** First login
- **Recommended duration:** 3 min
- **Narration topics:** Overview cards, store link, QR, recent requests
- **Important warnings:** —
- **Related lessons:** B03
- **Feature availability:** Available
- **Motion graphics opportunities:** Exploded dashboard layers

### B03 · Make your store yours: logo, banner, story and colour

- **Level:** Feature
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Customise the storefront
- **Prerequisites:** B02
- **Features covered:** V04 (see 01)
- **Screens required:** S-V03,S-P04 (see 05)
- **Demonstration scenario:** Set brand colour
- **Recommended duration:** 3 min
- **Narration topics:** Image sizes, headline/tagline limits, colour choice
- **Important warnings:** Tagline must stay true: Fendora handles delivery and payment
- **Related lessons:** B04
- **Feature availability:** Available
- **Motion graphics opportunities:** Colour swatch sweeping the storefront

### B04 · Create and publish a product listing

- **Level:** Feature
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Publish a complete, accurate listing
- **Prerequisites:** B02
- **Features covered:** V05,V06 (see 01)
- **Screens required:** S-V05 (see 05)
- **Demonstration scenario:** Red rose bouquet
- **Recommended duration:** 5 min
- **Narration topics:** Every field, photo rules, SKU, original price, stock, draft vs publish
- **Important warnings:** Listings go live immediately; Fendora can take them down
- **Related lessons:** B05
- **Feature availability:** Available
- **Motion graphics opportunities:** Product card building itself; photos snapping into gallery

### B05 · Edit, pause and manage stock

- **Level:** Feature
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Keep listings and stock accurate
- **Prerequisites:** B04
- **Features covered:** V07,V08 (see 01)
- **Screens required:** S-V04 (see 05)
- **Demonstration scenario:** Lower stock after a market day
- **Recommended duration:** 3 min
- **Narration topics:** Reserved vs available stock, pause, editing changes product version
- **Important warnings:** Editing a product with open requests forces a new request
- **Related lessons:** B06
- **Feature availability:** Available
- **Motion graphics opportunities:** Inventory bars filling and reserving

### B06 · Respond to an availability request in time

- **Level:** Workflow
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Confirm or decline within 60 minutes
- **Prerequisites:** B02
- **Features covered:** V09,V27 (see 01)
- **Screens required:** S-V07,S-V02 (see 05)
- **Demonstration scenario:** Hamper request arrives
- **Recommended duration:** 3 min
- **Narration topics:** What you see, Confirm availability reserves stock for 60 min, Decline, reminders and escalation
- **Important warnings:** Only confirm if you can supply the exact item
- **Related lessons:** B07
- **Feature availability:** Available
- **Motion graphics opportunities:** Countdown ring; notification ping

### B07 · From paid order to ready for collection

- **Level:** Workflow
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Start preparation and mark ready correctly
- **Prerequisites:** B06
- **Features covered:** V10 (see 01)
- **Screens required:** S-V07 (see 05)
- **Demonstration scenario:** Prepare the cake
- **Recommended duration:** 3 min
- **Narration topics:** Wait for "Payment is verified", notes, ready for collection, Fendora arranges dispatch
- **Important warnings:** Never prepare when told Fendora is reviewing a payment
- **Related lessons:** B08
- **Feature availability:** Available
- **Motion graphics opportunities:** Gift preparation demonstration; status transforms

### B08 · Preparation and packaging best practice (operational, not system-enforced)

- **Level:** Best practice
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Quality checks, photos, packaging, handover
- **Prerequisites:** B07
- **Features covered:** V10 (see 01)
- **Screens required:** S-V07 (see 05)
- **Demonstration scenario:** Quality checklist
- **Recommended duration:** 3 min
- **Narration topics:** Recommended practice; distinguish from system requirements
- **Important warnings:** Parcel checklist in the system is not switched on yet
- **Related lessons:** B07
- **Feature availability:** Operational guidance (not enforced in code)
- **Motion graphics opportunities:** Exploded gift box layers

### B09 · Talk to customers safely: messages and quick replies

- **Level:** Feature
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Use chat within the rules
- **Prerequisites:** B02
- **Features covered:** V13 (see 01)
- **Screens required:** S-V08 (see 05)
- **Demonstration scenario:** Answer a card question
- **Recommended duration:** 2.5 min
- **Narration topics:** Quick replies, unread badge, report
- **Important warnings:** Phone numbers in any form are refused and flagged
- **Related lessons:** B06
- **Feature availability:** Available
- **Motion graphics opportunities:** Message bubbles with blocked-number shake

### B10 · Run promo codes and flash sales

- **Level:** Feature
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Create vendor-funded promotions
- **Prerequisites:** B04
- **Features covered:** V20 (see 01)
- **Screens required:** S-V06 (see 05)
- **Demonstration scenario:** Weekend cake sale 15%
- **Recommended duration:** 3 min
- **Narration topics:** Vendor pays discount; promo on product price only; flash price locked at request
- **Important warnings:** Discounts reduce your earnings
- **Related lessons:** B11
- **Feature availability:** Available
- **Motion graphics opportunities:** Price tag slash animation

### B11 · Read your sales dashboard

- **Level:** Feature
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Interpret sales, top products and orders
- **Prerequisites:** B07
- **Features covered:** V15 (see 01)
- **Screens required:** S-V10 (see 05)
- **Demonstration scenario:** Month review
- **Recommended duration:** 2.5 min
- **Narration topics:** Sales = price × qty on verified payments
- **Important warnings:** Not your payout amount
- **Related lessons:** B12
- **Feature availability:** Available
- **Motion graphics opportunities:** Animated bar chart

### B12 · How you get paid: commission, earnings and bank account

- **Level:** Feature
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Understand commission and payout conditions
- **Prerequisites:** B11
- **Features covered:** V16,V17,V18 (see 01)
- **Screens required:** S-V12,S-V13 (see 05)
- **Demonstration scenario:** A ₦35,000 sale
- **Recommended duration:** 4 min
- **Narration topics:** 10% up to ₦100,000, 3% above; packaging/delivery no fee; paid after delivery verified; bank account check
- **Important warnings:** Vendor payouts are not switched on yet — record as "coming soon"
- **Related lessons:** B11
- **Feature availability:** Awaiting confirmation (flagged off)
- **Motion graphics opportunities:** Coins flowing through ledger states

### B13 · Settings: taking orders, readiness details and documents

- **Level:** Feature
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Configure phones, pickup address, documents, open/closed
- **Prerequisites:** B02
- **Features covered:** V21,V22 (see 01)
- **Screens required:** S-V13 (see 05)
- **Demonstration scenario:** Close for a holiday
- **Recommended duration:** 2.5 min
- **Narration topics:** Close my store for now, document review
- **Important warnings:** —
- **Related lessons:** B02
- **Feature availability:** Available
- **Motion graphics opportunities:** Toggle flip with store shutters

### B14 · Vendor troubleshooting: expired holds, product changed, payment review, delivery failed

- **Level:** Troubleshooting
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Know the correct action for each message
- **Prerequisites:** B07
- **Features covered:** V09,V10 (see 01)
- **Screens required:** S-V07 (see 05)
- **Demonstration scenario:** Five messages decoded
- **Recommended duration:** 4 min
- **Narration topics:** Messages and their meaning
- **Important warnings:** —
- **Related lessons:** B06
- **Feature availability:** Available
- **Motion graphics opportunities:** Notification cards flipping to answers

### B15 · Vendor FAQ

- **Level:** FAQ
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Common questions
- **Prerequisites:** B00
- **Features covered:** V05,V09,V16 (see 01)
- **Screens required:** various (see 05)
- **Demonstration scenario:** Q&A
- **Recommended duration:** 4 min
- **Narration topics:** Approval time, fees, why no customer contact, take-downs
- **Important warnings:** Do not promise payout timing
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** Kinetic Q&A

### B16 · Logistics parcel checklist and pickup area (preview)

- **Level:** Feature
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Preview the coming chain-of-custody checklist
- **Prerequisites:** B07
- **Features covered:** V11,V12 (see 01)
- **Screens required:** S-V07 (see 05)
- **Demonstration scenario:** Parcel photos and weight
- **Recommended duration:** 3 min
- **Narration topics:** 8 tasks
- **Important warnings:** Switched off: label as preview
- **Related lessons:** B07
- **Feature availability:** Awaiting confirmation (flagged off)
- **Motion graphics opportunities:** Parcel scan and seal animation

### B17 · Suspension, take-downs and staying in good standing

- **Level:** Advanced
- **Audience:** Approved and prospective vendors in Abuja
- **Learning objective:** Understand enforcement
- **Prerequisites:** B04
- **Features covered:** V26,V08 (see 01)
- **Screens required:** S-V01,S-V04 (see 05)
- **Demonstration scenario:** Listing taken down
- **Recommended duration:** 2 min
- **Narration topics:** Take-down note, edit to republish, suspension/reinstatement
- **Important warnings:** No reliability score exists yet
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** Shield and warning badges

## Programme C — Fendora for Administrators (restricted to authorised staff)

18 lessons, about 65 minutes in total.

| ID | Level | Title | Minutes | Availability |
|---|---|---|---|---|
| C00 | Overview | The Fendora operations console | 3 | Available |
| C01 | Beginner | Reviewing vendor applications | 3 | Available |
| C02 | Feature | Product oversight: pause and take down | 2 | Available |
| C03 | Workflow | Orders & finance: reading an order and its quote | 4 | Available |
| C04 | Workflow | Verifying payments: Paystack and manual bank receipts (two-person) | 4 | Available |
| C05 | Workflow | Fulfilment: dispatch, delivered with proof, failed delivery, returns | 5 | Available |
| C06 | Workflow | Cancellations, returns and recording refunds | 5 | Available (record-reported drill) |
| C07 | Advanced | Payment exceptions and financial holds | 4 | Available |
| C08 | Feature | Live activity and the delivery board | 2 | Available |
| C09 | Feature | Customer support cases | 2.5 | Available |
| C10 | Feature | Moderating reviews and reported chats | 3 | Available |
| C11 | Feature | Pricing: packaging options and delivery areas | 2.5 | Available |
| C12 | Feature | Platform promotions | 2 | Available |
| C13 | Advanced | Operations & audit: uploads, email exceptions, audit trail, health | 4 | Available |
| C14 | Advanced | Vendor payouts centre (preview) | 5 | Awaiting confirmation (flagged off) |
| C15 | Advanced | Logistics control centre (preview) | 5 | Awaiting confirmation (flagged off) |
| C16 | Troubleshooting | Admin troubleshooting playbook | 6 | Available |
| C17 | Best practice | Security, two-person rules and safe operations | 3 | Available |

### C00 · The Fendora operations console

- **Level:** Overview
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Navigate every admin area and the operating model
- **Prerequisites:** Admin account
- **Features covered:** A01,A02 (see 01)
- **Screens required:** S-A01,S-A02 (see 05)
- **Demonstration scenario:** Morning check
- **Recommended duration:** 3 min
- **Narration topics:** Vendors run listings; Fendora watches payment, checkout, delivery; live refresh
- **Important warnings:** Restricted material; never record real customer data
- **Related lessons:** C01
- **Feature availability:** Available
- **Motion graphics opportunities:** Exploded desktop dashboard

### C01 · Reviewing vendor applications

- **Level:** Beginner
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Approve, request changes, reject
- **Prerequisites:** C00
- **Features covered:** A03,A04 (see 01)
- **Screens required:** S-A03 (see 05)
- **Demonstration scenario:** Efe Hampers application
- **Recommended duration:** 3 min
- **Narration topics:** Review note, checks, self-review block
- **Important warnings:** Approval grants selling rights immediately
- **Related lessons:** C02
- **Feature availability:** Available
- **Motion graphics opportunities:** Application card stamp

### C02 · Product oversight: pause and take down

- **Level:** Feature
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Moderate listings
- **Prerequisites:** C00
- **Features covered:** A05 (see 01)
- **Screens required:** S-A04 (see 05)
- **Demonstration scenario:** Take down a mispriced listing
- **Recommended duration:** 2 min
- **Narration topics:** Notes to vendor, vendor must edit
- **Important warnings:** Prices/test listings on live store should be checked
- **Related lessons:** C01
- **Feature availability:** Available
- **Motion graphics opportunities:** Card flip to "taken down"

### C03 · Orders & finance: reading an order and its quote

- **Level:** Workflow
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Read the drawer; when to replace a quote
- **Prerequisites:** C00
- **Features covered:** A06,A07 (see 01)
- **Screens required:** S-A05 (see 05)
- **Demonstration scenario:** Inspect awaiting-payment order
- **Recommended duration:** 4 min
- **Narration topics:** State and version, quote replacement needs re-acceptance, recipient details
- **Important warnings:** Version conflicts: reload before acting
- **Related lessons:** C04
- **Feature availability:** Available
- **Motion graphics opportunities:** Drawer slide with layered panels

### C04 · Verifying payments: Paystack and manual bank receipts (two-person)

- **Level:** Workflow
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Record and verify receipts safely
- **Prerequisites:** C03
- **Features covered:** A07,C24 (see 01)
- **Screens required:** S-A05 (see 05)
- **Demonstration scenario:** Bank transfer of ₦33,000
- **Recommended duration:** 4 min
- **Narration topics:** Online payments verify themselves; manual receipts need a second admin; reject typo receipts
- **Important warnings:** Never verify without checking the bank; no live charges in training
- **Related lessons:** C05
- **Feature availability:** Available
- **Motion graphics opportunities:** Two keys turning

### C05 · Fulfilment: dispatch, delivered with proof, failed delivery, returns

- **Level:** Workflow
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Record each fulfilment step correctly
- **Prerequisites:** C04
- **Features covered:** A08 (see 01)
- **Screens required:** S-A05,S-A02 (see 05)
- **Demonstration scenario:** Cake out for delivery
- **Recommended duration:** 5 min
- **Narration topics:** Assign operator + tracking, upload and inspect proof, failed delivery and re-dispatch
- **Important warnings:** Proof must be approved image; notes 5+ chars
- **Related lessons:** C06
- **Feature availability:** Available
- **Motion graphics opportunities:** Map route animation; proof photo pin

### C06 · Cancellations, returns and recording refunds

- **Level:** Workflow
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Run the remedy and refund flow
- **Prerequisites:** C05
- **Features covered:** A09,A10 (see 01)
- **Screens required:** S-A05 (see 05)
- **Demonstration scenario:** Paid roses cancellation
- **Recommended duration:** 5 min
- **Narration topics:** Approve/reject, refund in Paystack, record refund (second admin), close remedy with restock
- **Important warnings:** Refunds move money outside Fendora; irreversible; two-person rule
- **Related lessons:** C07
- **Feature availability:** Available (record-reported drill)
- **Motion graphics opportunities:** Ledger balancing to zero

### C07 · Payment exceptions and financial holds

- **Level:** Advanced
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Resolve mismatches, duplicates and late payments
- **Prerequisites:** C04
- **Features covered:** A14 (see 01)
- **Screens required:** S-A09,S-A05 (see 05)
- **Demonstration scenario:** Duplicate charge
- **Recommended duration:** 4 min
- **Narration topics:** Hold reasons, reconcile, correct receipt, refund excess
- **Important warnings:** Never fulfil an order on financial hold
- **Related lessons:** C06
- **Feature availability:** Available
- **Motion graphics opportunities:** Red hold banner; reconciliation scales

### C08 · Live activity and the delivery board

- **Level:** Feature
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Monitor flow in real time
- **Prerequisites:** C00
- **Features covered:** A02 (see 01)
- **Screens required:** S-A02 (see 05)
- **Demonstration scenario:** Busy afternoon
- **Recommended duration:** 2 min
- **Narration topics:** Stages, feed filters
- **Important warnings:** —
- **Related lessons:** C05
- **Feature availability:** Available
- **Motion graphics opportunities:** Kanban columns animating

### C09 · Customer support cases

- **Level:** Feature
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Reply, add internal notes, resolve
- **Prerequisites:** C00
- **Features covered:** A11 (see 01)
- **Screens required:** S-A06 (see 05)
- **Demonstration scenario:** Delivery time question
- **Recommended duration:** 2.5 min
- **Narration topics:** Customer-visible vs internal
- **Important warnings:** Internal notes stay internal
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** Chat bubbles with privacy lock

### C10 · Moderating reviews and reported chats

- **Level:** Feature
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Take down/restore reviews; review reports
- **Prerequisites:** C00
- **Features covered:** A12,A13 (see 01)
- **Screens required:** S-A07,S-A08 (see 05)
- **Demonstration scenario:** Abusive review
- **Recommended duration:** 3 min
- **Narration topics:** Notes 5–500 chars, admins see only reported chats
- **Important warnings:** Another operator must review your own report
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** Moderation shield

### C11 · Pricing: packaging options and delivery areas

- **Level:** Feature
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Maintain rates and zones
- **Prerequisites:** C00
- **Features covered:** A15,A14 (see 01)
- **Screens required:** S-A12,S-A09 (see 05)
- **Demonstration scenario:** Add Premium gift box
- **Recommended duration:** 2.5 min
- **Narration topics:** Existing quotes keep prices; zones in Operations
- **Important warnings:** Price changes affect new quotes immediately
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** Price tags updating

### C12 · Platform promotions

- **Level:** Feature
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Run Fendora-funded codes and sales
- **Prerequisites:** C11
- **Features covered:** A16 (see 01)
- **Screens required:** S-A13 (see 05)
- **Demonstration scenario:** Valentine code
- **Recommended duration:** 2 min
- **Narration topics:** Funding difference vs vendor promos
- **Important warnings:** Fendora pays the discount
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** Confetti tag

### C13 · Operations & audit: uploads, email exceptions, audit trail, health

- **Level:** Advanced
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Keep the platform healthy
- **Prerequisites:** C00
- **Features covered:** A14,A22,A23 (see 01)
- **Screens required:** S-A09 (see 05)
- **Demonstration scenario:** Daily checks
- **Recommended duration:** 4 min
- **Narration topics:** Pending documents, email limit (Brevo 300/day default), retries, worker health, audit events
- **Important warnings:** Do not approve unclear documents
- **Related lessons:** C14
- **Feature availability:** Available
- **Motion graphics opportunities:** System health gauges

### C14 · Vendor payouts centre (preview)

- **Level:** Advanced
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Understand earnings ledger, holds, delivery verification and payouts
- **Prerequisites:** C06
- **Features covered:** A17 (see 01)
- **Screens required:** S-A11 (see 05)
- **Demonstration scenario:** Delivered roses → earning
- **Recommended duration:** 5 min
- **Narration topics:** States, four-eyes, approver list, agreement publish
- **Important warnings:** Paying vendors is switched off; founder approval needed
- **Related lessons:** C13
- **Feature availability:** Awaiting confirmation (flagged off)
- **Motion graphics opportunities:** Ledger flow diagram

### C15 · Logistics control centre (preview)

- **Level:** Advanced
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Preview shipments, providers, invoices, retention
- **Prerequisites:** C05
- **Features covered:** A18 (see 01)
- **Screens required:** S-A10 (see 05)
- **Demonstration scenario:** JAM-Forte quote
- **Recommended duration:** 5 min
- **Narration topics:** Chain of custody states, terms unconfirmed
- **Important warnings:** Switched off; JAM-Forte terms not confirmed; purge is irreversible
- **Related lessons:** C14
- **Feature availability:** Awaiting confirmation (flagged off)
- **Motion graphics opportunities:** Animated map and custody chain

### C16 · Admin troubleshooting playbook

- **Level:** Troubleshooting
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Resolve the top 15 issues
- **Prerequisites:** C00
- **Features covered:** A06,A07,A08,A14 (see 01)
- **Screens required:** various (see 05)
- **Demonstration scenario:** Rapid scenarios
- **Recommended duration:** 6 min
- **Narration topics:** Overdue vendor, expired hold, stale version, self-review, proof missing, email failures
- **Important warnings:** Use only supported resolutions
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** Problem → fix cards

### C17 · Security, two-person rules and safe operations

- **Level:** Best practice
- **Audience:** Fendora administrators and operators (restricted)
- **Learning objective:** Apply security rules
- **Prerequisites:** C00
- **Features covered:** A19,S02 (see 01)
- **Screens required:** — (see 05)
- **Demonstration scenario:** Shift handover
- **Recommended duration:** 3 min
- **Narration topics:** Admin granted only by script, self-review blocks, never share customer contacts, high-risk actions list
- **Important warnings:** Restricted
- **Related lessons:** —
- **Feature availability:** Available
- **Motion graphics opportunities:** Lock and key motif

