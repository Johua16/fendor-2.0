# 03 — Vendor user guide

How a vendor uses Fendora (audited commit `0cd7d51`). Screenshots: [screenshots/vendor/](screenshots/vendor/) (fictional stores "Bloom & Bow Abuja (demo)" and "Golden Oven Cakes (demo)").

**What Fendora does for you:** handles the customer relationship, payment, packaging/delivery quotes and delivery. **What you do:** keep listings and stock accurate, confirm availability quickly, prepare paid orders and hand them over. You never receive customer contact, recipient or payment details.

## 1. Apply
1. Create an account and choose **Vendor** (or **Sell on Fendora** / `/welcome` → "I’m a vendor"). Verify your email.
2. The application wizard (`/vendor/onboarding`, "VENDOR APPLICATION · STEP 1 OF 5"):
   - **Country**: Nigeria only.
   - **Personal details**: date of birth (you must be 18+), Nigerian phone number. Saved after step 2.
   - **Business details**: business name, location (5+ characters), registration number, business type (individual or company).
   - Agree to the Terms and Vendor Agreement and submit. Keep the page open until you submit.
3. You see **Application submitted**. Fendora reviews and notifies you: approved, changes requested (fix and resubmit) or rejected.

## 2. Your workspace
Sidebar: **Overview, My store, Products, Promotions, Orders, Messages, Customers, Sales, Payments & Revenue, Settings, View your public store, Help & Support, Log out**. On phones a bottom menu shows the main sections plus **More**.

**Overview** shows your store link (**Copy link**, **Share on WhatsApp**, **Download QR code**), attention cards (**Availability requests — Respond before Fendora’s deadline**, **Low-stock listings**, **Add a product**), metrics (product value requested, total requests, live products, reserved units) and **Recent requests**.

## 3. Set up your store (My store)
**Customise your store**: logo (square), banner (wide, at least 1600 × 600), **Headline** (60 characters, large on the banner), **Tagline** (120; "keep it true: Fendora handles delivery and payment"), **Your story** (600, optional), **Store colour** (Fendora colours or any colour you choose). **Save store**.

## 4. Add products
**Products → Add New Product** (`/vendor/products/new`):
- Product title (2–160), **Category** (flowers, cakes, hampers, personalised gifts, fashion, home, other), description (10–4000).
- **Add photos**: up to 8, JPEG/PNG/WebP up to 5 MB each; the first is the cover.
- **Price (NGN)**, **Stock quantity**, optional **Original price before discount** (shown crossed out; must be higher).
- SKU is created by Fendora ("Set by Fendora. It can’t be changed.").
- **Publish now** makes it live immediately, or **Save as draft**.

Fendora is told about every publish and can pause or take a listing down with a note (you see it on Products). A taken-down listing must be edited before you publish again. There is no delete; use **Pause**.

**Editing:** changes to live listings show straight away. If stock is reserved for a customer you see "This listing has reserved stock … Contact support before changing this listing." Editing creates a new product version, so customers with open requests must request again.

Product variations (sizes, colours) are not supported as options yet; create separate listings or explain in chat.

## 5. Respond to availability requests (most important)
1. You get a notification and email: "Confirm and reserve the requested stock, or decline if unavailable." The request appears in **Orders** with **Confirm availability** and **Decline** (and on Overview as **Review availability**).
2. You see the product and quantity only.
3. **Confirm availability** reserves that stock for 60 minutes while the customer completes checkout. Only confirm if you can supply that exact item.
4. **Decline** if you cannot. The customer is told the product is unavailable. (There is no "suggest an alternative" button; use Messages.)
5. **Deadline: 60 minutes.** You are reminded 5 minutes before. After the deadline Fendora staff are alerted; the request is not cancelled automatically.
6. If the customer does not pay within the hold, you are told "The stock hold expired. Check the request before acting." and must confirm again.

## 6. Prepare paid orders
1. Wait for "**Payment is verified. Open Orders and start preparation.**" Never start before this. If you see "Fendora is reviewing this payment. Do not start preparation." — wait.
2. Tap **Start preparation** (add a short note).
3. When the gift is ready tap **Mark ready for collection**. Status becomes "Awaiting Fendora collection and dispatch".
4. Fendora arranges collection and delivery; you see "Fendora is coordinating delivery", then "Fendora has recorded delivery."
5. **Parcel checklist** (8 tasks: inspect, photograph product, serial numbers, packaging condition, sealed-parcel photo, weight and dimensions, label with shipment reference, confirm ready) is part of the logistics system. It is **switched on in production since 10 Dec** (checked 18 Dec), but no live shipment has run yet; until Fendora books a delivery partner for an order it says "Fendora has not booked delivery for this order yet." Hand parcels only to the rider Fendora assigns; parcel details lock once a rider is assigned.

Recommended practice (not checked by the system): inspect the item, match the gift message and packaging Fendora gives you, photograph the finished gift, and keep it ready at your pickup address.

## 7. Messages and customers
- **Messages**: reply to customers, with quick replies ("Yes, it is available…", "Sorry, this item is out of stock…"). You may send prices and quantities, but never phone numbers in any form — they are blocked and repeat attempts are flagged. Use **Report** for abuse.
- **Customers**: activity by request (no contact details).

## 8. Promotions
**Promo codes and flash sales** — your store pays the discount.
- **New flash sale**: name, percent off, start/end (max 31 days), 1–100 of your products. Customers who request during the sale keep the sale price.
- **New promo code**: 3–20 letters/numbers, percent or naira off, minimum spend, total uses, dates. One use per customer; product price only.

## 9. Sales and money
- **Sales** (`/vendor/sales`): ranges 7 days … All time; sales over time, top products, orders, payout status. Sales = product price × quantity on payment-verified orders.
- **Payments & Revenue**: per order: sale, **Fendora fee**, **You earn**, status and reason (e.g. "Waiting for delivery", "Refund in progress"). Commission: **10% of the product price up to ₦100,000 and 3% above**; packaging and delivery are not part of your earnings and carry no fee. **Download statement** (CSV).
- Approved payout policy (founder, 18 Dec 2026): **payout due 24 hours after Fendora verifies delivery**. Earnings are already recorded (ledger on); **paying vendors is not switched on yet**, and the live setting is still 48 h until changed. Fendora needs your accepted vendor agreement and a verified bank account first.

## 10. Settings
- **Taking orders**: **Close my store for now** (customers cannot send new requests; open requests continue).
- **Vendor readiness**: primary and backup phone, pickup address, business verification document (reviewed by Fendora). **Save readiness settings**.
- **Delivery pickup area**: where delivery partners collect from (logistics, on since 10 Dec; pickup origins still being confirmed with the partner).
- **Getting paid**: 1. vendor agreement, 2. bank account (bank, account number, account name — must be your name or registered business name). **Save bank account**. A name mismatch shows a warning; Fendora checks the account.

## 11. Suspension
Fendora can suspend selling access with a note and reinstate it later (you are emailed). There is no reliability score or warning system yet.
