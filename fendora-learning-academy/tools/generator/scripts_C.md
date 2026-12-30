## C01 · The operations console and safe operation
**Programme:** C. Fendora for Administrators (STAFF ONLY) · **Runtime:** 4:00 · **Release:** Ready to produce · **Wave:** 1 · **Voice:** Programme voice 2 (calm)
**Objective:** Navigate the console and respect privileged-action rules.
**Demo staff:** Ada Okafor (demo admin), Bayo Adeyemi (demo admin).

**S1 · 0:00–0:20 · Opening**
Visual: Charcoal bumper with STAFF ONLY tag; console fades up.
OST: C01.T1 "Fendora Operations" · C01.T2 "Staff only — do not share"
VO: Welcome to Fendora operations. Everything in this programme is confidential, and every action you take is recorded.

**S2 · 0:20–1:30 · The console**
Visual: /admin sidebar highlight; Overview metrics; Priority queues; System health.
OST: C01.T3 "Priority queues: start here every day" · C01.T4 "System health"
VO: The sidebar has Overview, Live activity, Vendor applications, Products, Orders and finance, Customer support, Reviews, Reported chats, and Operations and audit, then Logistics, Vendor payouts, Packaging and delivery prices, and Promotions. Overview's priority queues show what needs action: vendor applications, bank accounts to verify, deliveries in progress, customers awaiting payment, financial holds and open support. System health shows email and background jobs. The header search box doesn't search yet.

**S3 · 1:30–2:45 · Two keys**
Visual: TwoKeys animation; examples listed.
OST: C01.T5 "Two-person rules" · C01.T6 "You can't approve your own work" · C01.T7 "Delivery verifier ≠ person who marked delivered"
VO: Some actions need two people. If you're the customer or the vendor on an order, you can't verify its payment or record its refund; another admin must. The person who marked an order delivered can't also verify that delivery for payouts. And you can't review your own application, product or chat report. If you see "Another administrator must…", that's the rule working. Ask a colleague.

**S4 · 2:45–3:40 · Irreversible actions**
Visual: Red-outlined list (outline only): verify payment, record refund, close remedy, correct receipt, publish agreement, retention purge.
OST: C01.T8 "Cannot be undone from the console" · C01.T9 "Read twice. Check the source. Then act."
VO: Some actions can't be undone from the console: verifying a payment, recording a refund, closing a remedy, correcting a receipt. Before you act, check the source, the bank, Paystack or the evidence, then act once. Admin access itself is granted only by Fendora's engineering team, never from the console.

**S5 · 3:40–4:00 · Close**
OST: C01.T10 "Never share screenshots with customer details"
VO: Never share screenshots containing customer details outside Fendora. Next: vendor applications.

---

## C02 · Vendor applications and vendor accounts
**Runtime:** 4:00 · **Release:** Ready · **Wave:** 2 · **Cross-role**
**Objective:** Review applications and manage vendor access.

**S1 · 0:00–1:40 · Reviewing an application**
Visual: /admin/vendors; Efe (demo applicant); Review note field; Approve / Request changes / Reject.
OST: C02.T1 "Write the review note first" · C02.T2 "Approve · Request changes · Reject"
VO: Open Vendor applications. Read the business details carefully. Write a review note first; the vendor sees it. Then approve, request changes if something needs fixing, or reject. Vendors are emailed the decision.

**S2 · 1:40–2:40 · Suspend and reinstate**
Visual: Suspend access on an approved vendor; Reinstate access.
OST: C02.T3 "Suspend with a clear note" · C02.T4 "Reinstate when resolved"
VO: If a vendor must stop selling, use Suspend access with a clear note. When it's resolved, Reinstate access. Customers can't be suspended from the console.

**S3 · 2:40–3:40 · Documents and bank accounts**
Visual: Operations → Pending secure uploads: Inspect, Approve, Reject (note). Payouts → Bank accounts: verify; name-mismatch warning; Ask vendor for ID.
OST: C02.T5 "Approve documents in Operations & audit" · C02.T6 "Bank name mismatch = warning, not a block"
VO: Business documents vendors upload appear in Operations and audit, under pending secure uploads. Inspect, then approve or reject with a note. Bank accounts are verified in Vendor payouts. If the account name doesn't match, it's a warning, not a block; you can ask the vendor for ID.

**S4 · 3:40–4:00 · Close**
OST: C02.T7 "Never verify your own account or application"
VO: And never verify your own application or bank account.

---

## C03 · Product oversight: pause and take down
**Runtime:** 2:00 · **Release:** Ready · **Wave:** 3 · **Cross-role**
**Objective:** Act on problem listings fairly.

**S1 · 0:00–0:40 · Vendors self-publish**
Visual: /admin/products filters All, Live, Paused, Draft, Taken down, Awaiting review.
OST: C03.T1 "Vendors publish directly" · C03.T2 "We monitor and act"
VO: Approved vendors publish directly; there's no review of each listing before it goes live. Your job is to monitor, and act when a listing breaks the rules.

**S2 · 0:40–1:40 · Pause or take down**
Visual: View → Pause (with note) vs Take down (vendor must edit before republishing).
OST: C03.T3 "Pause: temporary" · C03.T4 "Take down: vendor must fix and republish"
VO: Pause a listing for a temporary issue. Take down a listing that's misleading or not allowed; the vendor must edit it before publishing again. Always write a note the vendor can act on.

**S3 · 1:40–2:00 · Close**
OST: C03.T5 "Never say 'reviewed before publication'"
VO: When you talk to customers, never say listings are reviewed before publication. Say they're listed by an approved Fendora vendor.

---

## C04 · Orders and finance: reading an order
**Runtime:** 4:00 · **Release:** Ready · **Wave:** 1
**Objective:** Read any order and know the next action.

**S1 · 0:00–1:00 · The table and the drawer**
Visual: /admin/orders; Open → drawer with state and version.
OST: C04.T1 "Open any order" · C04.T2 "State + version"
VO: Orders and finance lists every order with its product, quantity, value and status. Open one to see the drawer. At the top: the state, and a version number that changes every time the order changes. If someone else changes it while you're looking, you'll be asked to reload.

**S2 · 1:00–2:30 · The order thread**
Visual: OrderThread with the 13 states used; where each is decided (customer / vendor / Fendora / system).
OST: C04.T3 "Who moves each step"
VO: Customers create requests, add details, accept quotes and pay. Vendors confirm or decline, then prepare and mark ready. Fendora records dispatch, delivery, failures and returns. The system expires holds, and verifies online payments with Paystack.

**S3 · 2:30–3:30 · Quotes and payment review**
Visual: Quote section (customers usually calculate their own); Create fulfilment quote / Replace accepted quote; Payment review panel.
OST: C04.T4 "Customers normally calculate their own quote" · C04.T5 "Replacing a quote means the customer accepts again"
VO: Customers normally calculate their own total from standard prices. You can create or replace a quote when needed, but replacing an accepted quote means the customer must accept again. The Payment review panel shows every Paystack attempt, receipt, refund and the net amount received.

**S4 · 3:30–4:00 · Close**
OST: C04.T6 "Next: payments"
VO: Next: payment verification and exceptions.

---

## C05 · Payments: verification, exceptions and financial holds
**Runtime:** 5:00 · **Release:** Ready · **Wave:** 1 · **Cross-role**
**Objective:** Handle payment confirmation and problems safely.

**S1 · 0:00–1:10 · Automatic Paystack verification**
Visual: Journey Map: Paystack → webhook/callback → Fendora server check (exact reference, amount, naira) → Confirmed; vendor notified.
OST: C05.T1 "Paystack payments are verified automatically" · C05.T2 "Exact reference, amount and currency"
VO: Most payments arrive through Paystack and are verified automatically. Fendora checks the reference, the exact amount and the currency with Paystack itself. When everything matches, stock is deducted, the order is confirmed and the vendor is told to prepare. You don't need to do anything.

**S2 · 1:10–2:40 · When it doesn't match**
Visual: Financial hold states: mismatch, duplicate charge, payment for an expired hold.
OST: C05.T3 "Mismatch or duplicate → financial hold" · C05.T4 "The money is kept, the order waits"
VO: If something doesn't match, a different amount, a second payment, or a payment after the hold expired, Fendora keeps the money and puts the order on financial hold. Nothing is confirmed automatically. You'll find these in Operations and audit under payment exceptions and financial holds.

**S3 · 2:40–3:50 · Resolving a hold**
Visual: Drawer: Remedies and refunds → reconcile; correct receipt; refund excess (links to C07).
OST: C05.T5 "Check Paystack first" · C05.T6 "Refund excess, correct, or reconcile"
VO: To resolve a hold, check the transaction in Paystack first. Then, depending on what you find: refund the extra amount, correct the receipt, or reconcile the order. Write clear notes; they're part of the audit record.

**S4 · 3:50–4:40 · Manual bank receipts (only if enabled)**
Visual: Record observed bank receipt → second admin Verify against bank; Reject receipt.
OST: C05.T7 "Recorded by one admin, verified by another" · C05.T8 "Only if Fendora offers bank transfer"
VO: If Fendora ever accepts a direct bank transfer, one admin records the receipt, and a different admin verifies it against the bank statement. A typo can be rejected, and it stays in the audit trail.

**S5 · 4:40–5:00 · Close**
OST: C05.T9 "Never verify a payment you haven't checked"
VO: Never verify a payment you haven't seen in the bank or in Paystack.

**Production notes:** Paystack dashboard shown only as a neutral mock. Bank-transfer checkout is not offered to customers; present S4 as an internal procedure only.

---

## C06 · Fulfilment: dispatch, delivery, failure and verification
**Runtime:** 5:00 · **Release:** Ready · **Wave:** 2 · **Cross-role**
**Objective:** Move paid orders to verified delivery.

**S1 · 0:00–0:50 · Delivery board**
Visual: /admin/activity Delivery board columns.
OST: C06.T1 "Paid · waiting for vendor → Delivered"
VO: Live activity's delivery board shows every paid order, from "waiting for vendor" to "delivered". Chase anything stuck.

**S2 · 0:50–2:00 · Dispatch**
Visual: Drawer → Order fulfilment: assign operator, tracking reference (3–100 chars), note → Out for delivery.
OST: C06.T2 "Assign an operator + tracking reference"
VO: When the vendor marks an order ready, record the dispatch: assign the operator responsible, add the tracking reference and a note. The order goes Out for delivery.

**S3 · 2:00–3:20 · Delivered, or failed**
Visual: Upload proof → approve upload → tick proof checked → Delivered. Alternative: Delivery failed → dispatch again.
OST: C06.T3 "Delivered needs approved proof" · C06.T4 "Failed? Record it, then dispatch again"
VO: To mark Delivered you need proof: upload it, make sure the upload is approved, inspect it and tick that you checked it. If delivery fails, record Delivery failed with a note; you can dispatch again when it's rearranged.

**S4 · 3:20–4:30 · Verifying delivery (four-eyes)**
Visual: Payouts → verify delivery; the same admin blocked ("The operator who marked the order delivered cannot also verify it."); Bayo verifies.
OST: C06.T5 "A second person verifies delivery"
VO: Delivery verification is a separate step, done by a different person from the one who marked it delivered. It's what makes a vendor's earning eligible for payout, so check the evidence yourself.

**S5 · 4:30–5:00 · Close**
OST: C06.T6 "Courier partners: see the logistics lessons"
VO: When an order goes through a delivery partner, use the logistics control centre instead. That's covered in its own lessons.

---

## C07 · Cancellations, returns and refunds
**Runtime:** 5:00 · **Release:** Ready · **Wave:** 2 · **Cross-role**
**Objective:** Decide remedies and record refunds correctly.

**S1 · 0:00–1:10 · The customer's request**
Visual: Remedy request (cancel before dispatch / return) arriving; drawer Remedies and refunds.
OST: C07.T1 "Cancel before dispatch · Return"
VO: Customers who've paid can ask to cancel before dispatch, or for a return. The request appears in the order's Remedies and refunds section.

**S2 · 1:10–2:10 · Decide**
Visual: Approve / Reject with note (10+ characters); refund limit = accepted total.
OST: C07.T2 "Approve or reject with a clear note"
VO: Approve or reject, with a note the customer will understand. The refund can't exceed what the customer accepted and paid.

**S3 · 2:10–3:40 · Pay, then record**
Visual: Mock Paystack refund → Record refund: reference, amount, "bank refund checked", payout acknowledgement. Second admin if you're on the order.
OST: C07.T3 "1. Send the refund in Paystack or the bank" · C07.T4 "2. Record it in Fendora"
VO: Fendora records refunds; it doesn't send the money itself. First, process the refund in Paystack or the bank. Then record it here: the reference, the amount, and confirm you checked the refund completed. If a vendor payout is in progress or already paid, you'll be warned.

**S4 · 3:40–4:40 · Returns and closing**
Visual: Returned with proof; Close remedy: restock quantity, stock checked; "All recorded funds must be refunded before closing."
OST: C07.T5 "Returns: item back first" · C07.T6 "Close only when the balance is zero"
VO: For a return, mark the order returned with proof first. Close the remedy only when every recorded payment has been refunded; set how many units go back into stock and confirm you checked it.

**S5 · 4:40–5:00 · Close**
OST: C07.T7 "Each step is permanent and audited"
VO: Every step here is permanent and audited. Take your time.

---

## C08 · Live activity and the delivery board
**Runtime:** 2:00 · **Release:** Ready · **Wave:** 3
**Objective:** Keep the day moving.

**S1 · 0:00–2:00 · Tour**
Visual: Metrics PAID TODAY, AWAITING PAYMENT, IN DELIVERY, FINANCIAL HOLDS; delivery board; activity feed filter (Everything / Orders, payments & delivery / Vendor products).
OST: C08.T1 "Four numbers that matter" · C08.T2 "Filter the feed"
VO: Live activity is your control room. Four numbers: paid today, awaiting payment, in delivery, and financial holds. The delivery board shows where every paid order is. The activity feed shows orders, payments, deliveries and new vendor products as they happen; filter it to focus. Anything that sits too long in one column needs a nudge.

---

## C09 · Customer support cases
**Runtime:** 2:30 · **Release:** Ready · **Wave:** 2 · **Cross-role**
**Objective:** Resolve customer cases well.

**S1 · 0:00–1:40 · Working a case**
Visual: /admin/support: shared box; Reply to customer; Add internal note; Resolve.
OST: C09.T1 "Reply = customer sees it" · C09.T2 "Internal note = staff only"
VO: Open Customer support. Write in the shared box, then choose carefully: Reply to customer sends it to them and marks the case waiting for the customer. Add internal note is for staff only. Resolve when it's done.

**S2 · 1:40–2:30 · Escalate**
OST: C09.T3 "Payment or delivery issue? Open the order"
VO: If it's about a payment or delivery, open the order and work it there, then come back and reply. Never promise refunds or delivery times before they're confirmed.

---

## C10 · Moderating reviews and reported chats
**Runtime:** 3:00 · **Release:** Ready · **Wave:** 3
**Objective:** Moderate fairly and privately.

**S1 · 0:00–1:20 · Reviews**
Visual: /admin/reviews Live / Taken down; Take down or restore with a 5–500 character note.
OST: C10.T1 "Take down only for rule breaks" · C10.T2 "Always add a note"
VO: Reviews can be taken down when they break the rules, not because they're negative. Add a note every time; you can restore a review later.

**S2 · 1:20–3:00 · Reported chats**
Visual: /admin/messages: only reported conversations; dismiss, close or reopen with a note; SELF_REVIEW.
OST: C10.T3 "You can read only reported chats" · C10.T4 "Dismiss · Close · Reopen"
VO: Chats are private. You can read a conversation only when someone reports it. Then dismiss the report, close the conversation, or reopen it, with a note. If the report involves you, another admin must review it.

---

## C11 · Prices and promotions
**Runtime:** 3:00 · **Release:** Ready · **Wave:** 3
**Objective:** Maintain packaging and delivery prices and run platform promotions.

**S1 · 0:00–1:30 · Prices**
Visual: /admin/pricing (demo values with Demo price tags): packaging Save rate; Add option; delivery areas Save rate. Delivery coverage in Operations.
OST: C11.T1 "Every delivery area needs a price" · C11.T2 "Existing quotes keep their totals"
VO: Packaging and delivery prices decide customer totals automatically. Edit a price and tap Save rate; quotes already given keep their totals. Every active delivery area needs a price; if it has none, customers choosing that area can't get a total. New areas are created in Operations and audit, under delivery coverage.

**S2 · 1:30–2:40 · Platform promotions**
Visual: /admin/promotions: same tools as vendors, funded by Fendora.
OST: C11.T3 "Platform promotions are funded by Fendora"
VO: Promotions here work like vendors' promotions, but across all products, and Fendora pays the discount.

**S3 · 2:40–3:00 · Close**
OST: C11.T4 "Carrier rates are not customer prices"
VO: Remember: a delivery partner's carrier rate isn't automatically the customer's delivery price.

---

## C12 · Operations and audit: uploads, email and health
**Runtime:** 4:00 · **Release:** Ready · **Wave:** 3
**Objective:** Keep the platform healthy.

**S1 · 0:00–4:00 · Walkthrough**
Visual: /admin/operations: payment exceptions, financial holds, email usage and exceptions (retry), recorded refunds, pending secure uploads, recent audit events, customer text updates status, delivery coverage. Overview System health.
OST: C12.T1 "Check daily" · C12.T2 "Uploads: inspect before approving" · C12.T3 "Email exceptions: retry"
VO: Operations and audit is where problems surface. Check it daily. Payment exceptions and financial holds come first. Then email: Fendora sends emails within a daily limit; failed ones appear here, and you can retry them. Pending secure uploads, like delivery proof and vendor documents, must be inspected before you approve them. Recent audit events show who did what. Text and WhatsApp updates are not switched on. And delivery coverage is where delivery areas are created.

---

## C13 · Vendor payouts centre
**Runtime:** 6:00 · **Release:** AWAITING RELEASE · **Wave:** 4 · **Cross-role**
**Objective:** Run payouts safely once switched on.
**Do not publish until:** paying vendors is switched on; release window = 24 hours; provider arrangement confirmed; first verified payout completed.

**S1 · 0:00–1:00 · Where we are**
Visual: /admin/payouts banner "Earnings are being recorded. Paying vendors is switched off." (at capture time this may differ).
OST: C13.T1 "Earnings recorded on every verified payment"
VO: Every verified customer payment creates a vendor earning: the sale, minus Fendora's fee. The payouts centre is where those earnings become payments to vendors.

**S2 · 1:00–2:30 · Earnings and holds**
Visual: Overview tiles: Awaiting delivery check, Ready to pay, On hold…; Earnings tab filtered; hold reasons.
OST: C13.T2 "Awaiting delivery check → Delivery verified → Payout eligible" · C13.T3 "Holds explain themselves"
VO: Earnings move from Awaiting delivery check, to Delivery verified, to Payout eligible. An earning only becomes eligible when delivery is verified by a second person, the twenty-four-hour settlement period has passed, the vendor has accepted the agreement, their bank account is verified, and no refund, dispute or review is open. Each hold says why.

**S3 · 2:30–4:20 · Paying**
Visual: Create payout → another approver approves (four-eyes; only configured approvers) → manual bank transfer from Fendora's account → Record as paid (reference) → Reconciliation.
OST: C13.T4 "Created by one person, approved by another" · C13.T5 "Pay from the bank, then record the reference"
VO: A payout is created by one person and approved by another; only named approvers can approve. Then the transfer is made from Fendora's business account to the vendor's verified account, and recorded with its bank reference. Reconciliation checks that every recorded payout matches the bank.

**S4 · 4:20–5:30 · Refunds after payout and failures**
Visual: Refund allocation; recovery from next payout; failed/returned by bank.
OST: C13.T6 "Refund after payout? Allocate and recover" · C13.T7 "Failed transfer? Check, then retry"
VO: If a refund happens after the vendor was paid, allocate who bears it; any amount owed is taken from the vendor's next payout, and they see why. If a transfer fails, check the bank details before retrying.

**S5 · 5:30–6:00 · Close**
OST: C13.T8 "Never call it escrow" · C13.T9 "Payout due 24 hours after verified delivery"
VO: Two phrases to get right with vendors: payout is due twenty-four hours after verified delivery, and Fendora is not an escrow service; we receive payments into our business account and pay vendors after fulfilment checks.

**Production notes:** Capture only after the switch-on; re-verify every label. No real amounts or bank details.

---

## C14 · Logistics control centre: partners, bookings and handover
**Runtime:** 6:00 · **Release:** AWAITING RELEASE · **Wave:** 4 · **Cross-role**
**Objective:** Book, track and verify courier deliveries with any partner.
**Do not publish until:** first verified live shipment; zone-area mapping complete; partner terms v2 and rate card marked agreed in the system.

**S1 · 0:00–1:00 · Partners**
Visual: /admin/logistics → Providers & pricing: partner list (active/inactive), terms version, rate card, zone areas. PartnerCard insert for JAM-Forte (staff only).
OST: C14.T1 "Any partner, same workflow" · C14.T2 "Terms, rates and zones are versioned"
VO: Fendora works with more than one delivery partner over time. Each partner has versioned terms, a rate card and a map of which of our delivery areas fall in which of their zones. The workflow you'll learn is the same for every partner.

**S2 · 1:00–1:40 · Partner card: JAM-Forte (insert, regenerated per partner)**
Visual: PartnerCard: non-exclusive; direct vendor-to-recipient; Mon–Sat 8:00–18:00, booking cut-off 17:00; max 25 kg; max declared ₦100,000 (more needs written acceptance); waiting 15 min free then ₦500 per 10 min; 50% if cancelled after dispatch; daily invoices, pay undisputed in 3 days; incidents: claim within 48 h, report within 7 business days; carrier rates 1A ₦1,700 · 1B ₦3,000 · 2 ₦4,000 · 3 ₦6,000 · 4 ₦7,000 ("carrier rates, not customer prices").
VO: Our current partner is JAM-Forte. Bookings are accepted by them case by case, Monday to Saturday, eight to six, with a five p.m. booking cut-off. Parcels up to twenty-five kilos and one hundred thousand naira declared value; anything above needs their written acceptance. These are their carrier rates; they're not customer prices.

**S3 · 1:40–3:20 · A shipment's journey**
Visual: Shipment states with real labels: Awaiting logistics quotation → Awaiting logistics acceptance → Ready for payment / Paid → Preparing parcel → Ready for pickup → Rider assigned → Collected → In transit → Delivered, pending verification → Delivery verified.
OST: C14.T3 "Open shipment → quote → partner accepts" · C14.T4 "Book through the partner's channel"
VO: Open a shipment for the order, issue the quote, and book it through the partner's channel; for JAM-Forte today, that's their WhatsApp group or app. Record the partner's acceptance and booking reference. Once the vendor's parcel checklist is complete, it's Ready for pickup.

**S4 · 3:20–4:50 · Handover and evidence**
Visual: Rider assigned (name, phone, ID reference required); Collected with pickup evidence; Delivered with code/signature/approved exception; "Too many wrong codes…".
OST: C14.T5 "Rider identity before pickup" · C14.T6 "Delivery code, signature, or approved exception"
VO: Record the rider's name, phone and ID before pickup, then the pickup evidence. At delivery, the recipient's six-digit code, a signature, or, rarely, an approved documented exception, confirms the handover. Then a second person verifies the delivery.

**S5 · 4:50–6:00 · Holds and high value**
Visual: High value bucket; provider approval required; holds; exceptions bucket.
OST: C14.T7 "High value needs written partner acceptance" · C14.T8 "Never promise delivery times or unlimited compensation"
VO: High-value parcels need the partner's documented approval and any insurance arrangement before booking. Problems go on hold or become incidents; that's the next lesson. And never promise customers a guaranteed time or unlimited compensation.

**Production notes:** PartnerCard generated from `config/partners/jam-forte.json`; carrier rates appear only in this staff lesson. Confirm the JAM-Forte logo permission or use the name only.

---

## C15 · Logistics finance: charges, incidents and invoices
**Runtime:** 4:00 · **Release:** AWAITING RELEASE · **Wave:** 4
**Objective:** Control delivery costs and claims.
**Do not publish until:** as C14, plus terms v2 with the 3-day payment term; incident deadlines agreed as a system rule or a written ops rule; a pass-through policy decision (or explicit "Fendora absorbs").

**S1 · 0:00–1:20 · Extra charges**
Visual: Shipment finance: record waiting charge (partner reference or rider arrival time), cancellation charge (only if dispatched); approve with explicit payer.
OST: C15.T1 "Every charge needs evidence" · C15.T2 "Charges are invoiced to Fendora"
VO: Partners can charge extra, for example waiting beyond fifteen minutes, or a cancellation after the rider was dispatched. Record each charge with the partner's reference or the rider's arrival time, so it's never charged twice, attach evidence, and approve it. These charges are invoiced to Fendora. Don't tell customers or vendors they'll pay them; there's no approved pass-through policy.

**S2 · 1:20–2:40 · Incidents**
Visual: Open incident; entries; claim ceiling warning; settle or write off.
OST: C15.T3 "Claim within 48 hours" · C15.T4 "Report within 7 business days"
VO: If a parcel is lost, damaged or delayed badly, open an incident straight away. Our agreement asks for claims within forty-eight hours, and a full report within seven business days where practicable. Record what's expected, then settle or write it off before closing.

**S3 · 2:40–3:50 · Daily invoices**
Visual: Invoices tab: add lines, reconcile against shipments, mark paid with reference.
OST: C15.T5 "Reconcile every line" · C15.T6 "Pay undisputed invoices within 3 days"
VO: Partners invoice daily. Add the invoice, reconcile each line against our shipments and approved charges, dispute anything that doesn't match, and pay undisputed amounts within three calendar days, then record the payment reference.

**S4 · 3:50–4:00 · Close**
OST: C15.T7 "Performance & margin shows the cost of delivery"
VO: Performance and margin shows what delivery really costs us. Check it weekly.

**Production notes:** The system currently stores a 7-day payment term (proposed); do not film until updated to 3 days.

---

## C16 · Admin troubleshooting playbook
**Runtime:** 5:00 · **Release:** Ready · **Wave:** 2
**Objective:** Resolve the most common blocked actions.
Format: twelve cards: exact message → meaning → what to do. Strings C16.Q1–Q12.

1. **"Another administrator must review this order." / "Another operator must…"** (SELF_REVIEW) — You're on the order; ask a colleague.
2. **"The operator who marked the order delivered cannot also verify it."** (FOUR_EYES) — A different admin verifies.
3. **"Reload the order." / "… changed. Reload before continuing."** (STALE_VERSION) — Someone changed it; reload, re-check, repeat.
4. **"Verify actual receipt in Fendor's bank account."** — Tick the bank check only after checking the statement.
5. **"Received funds exceed the supported quote range."** — Mismatch: investigate in Payment exceptions; refund the excess or correct.
6. **"Only excess funds can be refunded here after confirmation…"** — Approve a remedy first.
7. **"Record completed refunds of all remaining funds first."** — Record each refund before closing.
8. **"Confirm physical return with evidence first."** — Mark returned with approved proof.
9. **"Assign a Fendor operator."** — Dispatch needs an operator and tracking reference.
10. **Delivered refused** — Approve the proof upload, inspect, tick proof checked.
11. **"A vendor payout for this order is in progress…"** — Wait or cancel the payout before refunding.
12. **"Test payment simulation is disabled."** — Never simulate in production.

VO pattern: "If you see '[message]', it means [meaning]. [What to do]." Note on screen: some messages still say "Fendor"; it's the same company.
