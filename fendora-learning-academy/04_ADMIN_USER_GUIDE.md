# 04 — Administrator user guide (RESTRICTED: authorised Fendora staff only)

Audited commit `0cd7d51`. Screenshots: [screenshots/admin/](screenshots/admin/) (fictional data). Never record real customer names, phones, addresses, payment references or bank details in training material.

## Roles and permissions
- One role: **admin**. Granted only by a server script on a verified account (`npm run admin:grant -- <email>`); there is no UI to add admins or set levels.
- Extra controls on top of the role: **two-person rules** (an admin who is the customer or vendor on an order cannot verify its payment or record its refund; the operator who marked an order delivered cannot verify that delivery for payouts; another operator must review your own chat report) and **PAYOUT_APPROVER_IDS** for payout approval.
- Customers can't be managed from a dedicated screen (no customer list); you reach them through orders and support cases.

## The console
Sidebar: **Overview, Live activity, Vendor applications, Products, Orders & finance, Customer support, Reviews, Reported chats, Operations & audit**, then **Logistics control centre** (only when switched on), **Vendor payouts**, **Packaging & delivery prices**, **Promo codes & flash sales**, **Open marketplace**, **Log out**. Pages refresh by themselves. The header search box does not search yet.

## Overview (`/admin`)
Metrics: VENDOR REVIEW (submitted applications), LIVE PRODUCTS, TOTAL ORDERS (and overdue availability requests), SUPPORT. **Priority queues**: Vendor applications, Bank accounts to verify (when the earnings ledger is on), Deliveries in progress, Awaiting customer payment, Financial holds, Open support. **System health**: email jobs pending/failed, provider exceptions, email sent today vs daily limit, worker last run.

## Live activity (`/admin/activity`)
PAID TODAY, AWAITING PAYMENT, IN DELIVERY, FINANCIAL HOLDS; **Delivery board** columns: Paid · waiting for vendor, Vendor preparing, Ready for pickup, Out for delivery, Delivery failed, Delivered (last 7 days); **Activity feed** filter: Everything / Orders, payments & delivery / Vendor products.

## Vendor applications (`/admin/vendors`)
Write a **Review note** (3+ characters) first, then **Approve**, **Request changes** or **Reject** a submitted application; **Suspend access** for approved vendors; **Reinstate access** for suspended ones (vendor emailed). You cannot review your own application. Document uploads from vendor readiness settings are approved in Operations & audit.

## Products (`/admin/products`)
Filters: All, Live, Paused, Draft, Taken down, Awaiting review. Actions with a note to the vendor: **View**, **Pause**, **Take down** (vendor must edit before republishing), **Approve** (only for old under-review listings). Vendors publish without approval.

## Orders & finance (`/admin/orders`)
Table: reference, product, qty, value, status, **Open**. The drawer shows state and version, then:
1. **Create fulfilment quote / Replace accepted quote** — packaging (NGN), delivery (NGN), customer-facing plan; **Send quote**. Replacing an accepted quote makes the customer accept again. (Customers normally calculate their own quote from standard rates.)
2. **Record observed bank receipt** — bank reference, amount, review note → **Record for review**. Then a *different* admin taps **Verify against bank**. **Reject receipt** for a typo (kept for audit).
3. **Payment review** — Paystack attempts, receipts, refunds, net received.
4. **Order fulfilment** — guidance ("Waiting for the vendor", "Arrange and record dispatch", "Monitor the delivery", "Resolve the failed delivery"), recipient name/phone/address/instructions, and forms to record **dispatch** (assign operator, tracking reference, note), **delivery failed**, **delivered** (upload proof, inspect, tick), **returned**.
5. **Remedies and refunds** — review a customer's cancellation/return (approve/reject with 10+ char note), record a refund after paying it in Paystack/bank (reference, amount, "bank refund checked", payout acknowledgement — second admin), close the remedy (restock quantity, stock checked), correct a receipt, reconcile a financial hold.

High-risk: verifying payments, recording refunds, closing remedies, correcting receipts. All are audited and cannot be undone from the UI.

## Customer support (`/admin/support`)
Write in the shared box, then **Reply to customer** (case → waiting for customer), **Add internal note** (never shown to the customer) or **Resolve**.

## Reviews (`/admin/reviews`) and Reported chats (`/admin/messages`)
Reviews: Live / Taken down; **Take down** or restore with a 5–500 character note. Reported conversations: read only reported chats; dismiss, close or reopen with a note.

## Operations & audit (`/admin/operations`)
PAYMENT EXCEPTIONS (failed or expired attempts, failed webhooks), FINANCIAL HOLDS, EMAIL USAGE, EMAIL EXCEPTIONS; **Recorded refunds**; **Pending secure uploads** (Inspect, Approve, Reject with note); **Recent audit events**; **Customer text updates** status; **Delivery coverage** (add/edit zones: name, state, city, active); **Email delivery exceptions** (retry).

## Packaging & delivery prices (`/admin/pricing`)
Edit each packaging option and delivery area price (**Save rate**), add a packaging option (**Add option**). "Existing quotes keep their agreed totals." Zones themselves are created in Operations.

## Promo codes & flash sales (`/admin/promotions`)
Same tools as vendors but across all products and funded by Fendora.

## Vendor payouts (`/admin/payouts`) — ledger on, paying switched off
Banner: "Earnings are being recorded. Paying vendors is switched off." Tabs: **Overview** (awaiting delivery check, ready to pay, on hold, processing, paid, commission, refund/dispute exposure), **Earnings** (filter by state), **Payouts**, **Bank accounts** (verify vendor accounts; ask vendor for ID), **Reconciliation**, **Agreement** (publish the vendor agreement — needs legal reference). Delivery verification requires a second person. Turning on payouts needs founder approval (see `docs/payouts/runbook.md`).

## Logistics control centre (`/admin/logistics`) — on, no live shipments yet (checked 18 Dec 2026)
Tabs: **Shipments** (Active, Pending quotes, Awaiting pickup, In delivery, Exceptions, High value, Verified, All; **Open shipment**), **Providers & pricing**, **Invoices**, **Performance & margin**, **Data retention**. JAM-Forte is **active** (manual booking via WhatsApp group / JAM-Forte app); Fendora delivery is inactive. The JAM-Forte contract was countersigned 16 Dec 2026, but its terms and rate card are still marked "proposed" in the system, the payment term reads 7 days instead of the signed 3, and no Fendora delivery area is mapped to a JAM-Forte zone yet. Carrier rates are not customer prices; extra charges are invoiced to Fendora and no pass-through policy exists. The retention purge is irreversible and separately switched off.

## Daily routine (recommended practice)
1. Overview: clear vendor applications and overdue availability requests.
2. Live activity: move paid orders along; chase "Paid · waiting for vendor".
3. Operations: payment exceptions, financial holds, uploads, email failures.
4. Support and reported chats.
