# Logistics: daily operations (JAM-Forte pilot)

Who: a Fendora admin who is neither the customer nor the vendor on the order. Where:
`/admin/logistics` (shown while `LOGISTICS_ENABLED=true`). JAM-Forte has no API: every booking is
made by phone or WhatsApp and recorded here. Enable, pilot and rollback steps are in
`logistics-rollback.md`; the API contract is `docs/handoffs/logistics-api.md`.

## Every morning

1. **Shipments → Pending quotes.** For each shipment:
   - Check the pickup area with the vendor and the address and landmark with the customer. Tick
     both in *Verify route*.
   - *Issue delivery quote*. The zone comes from the zone map, or the area name; pick it if neither
     matches. Use an adjustment only with a reason.
   - Send the quote, declared value and window to JAM-Forte. When they agree, record
     *Provider accepted* with their message reference. While the liability terms are still
     proposed, the form asks for an override reason.
   - High-value parcels (over ₦100k declared) need JAM-Forte's written approval and the
     insurance arrangement in *Approve risk review*. Over ₦300k is refused.
2. **Exceptions and High value.** Read each one and decide the next step the same day.
3. **Data retention.** Check *Blocked* for anything that needs a decision.

## Through the day

- **Paid shipments.** The vendor sees *Parcel checklist* on the order. Chase vendors whose
  checklist is incomplete close to the pickup window.
- **Book the rider** when the shipment is *Ready for pickup*. Book with JAM-Forte, then
  *Move shipment → Rider assigned* with their booking reference and the rider's name, phone and ID.
  This sends the customer a 6-digit delivery code. The same booking reference cannot be used
  twice.
- **Pickup.** *Collected* needs the rider's pickup photo.
- **Delivery.** *Delivered, pending verification* needs the rider's delivery photo. Then
  *Check the delivery code* with the code the rider reports (5 tries), and *Delivery verified*
  with "Recipient gave the delivery code". If there is no code:
  - use a signature photo, or
  - approve a documented exception with evidence and a reason.
- **Surprise deliveries.** Never call the recipient. The rider calls the sender's number shown in
  the panel. The vendor sees a "keep it discreet" note.
- **Recipient photos.** Only when the panel says the sender gave consent. Otherwise photograph
  the parcel at the door.

## Extra charges and incidents

- Record JAM-Forte's waiting, cancellation, return, redelivery or extra-stop charges on the
  shipment with their reference and evidence.
- Approve each charge with an explicit payer: Fendora, customer, vendor or provider. The
  founder has not set a payer policy yet; until then, ask the founder when unsure.
- Damage, loss, theft or delay: *Open an incident* and attach photos.
  - Record what is expected and what is actually paid or received in the three ledgers:
    customer refund, provider claim and vendor recovery.
  - A customer refund recorded here is only a record. Pay it through the order's refund screen,
    which needs founder approval.
  - Close the incident when every expected amount is settled or written off.
- Place a **legal hold** on any shipment whose evidence may be needed later (dispute, chargeback,
  claim).

## Weekly (Monday)

1. **Invoices.**
   - Record each JAM-Forte invoice with its lines (booking reference, amount, description).
   - Fix or dispute every issue reconciliation shows: unknown booking, amount differs from the
     agreed cost plus approved charges, double billing, unapproved charge.
   - Mark it *Reconciled*. Use an override only with a note.
   - Pay by bank transfer within the payment term (7 days, proposed), then *Record payment* with
     the bank reference.
2. **Performance & margin.** Review last week's deliveries, failed attempts, incidents and
   margin, and note anything for the founder.

## Monthly

- **Data retention → Preview.** Purging stays off (`LOGISTICS_RETENTION_PURGE` unset) until the
  founder approves the retention period and the first purge. When approved:
  1. Take an RDS snapshot.
  2. Switch the flag on.
  3. Purge the due shipments with the typed confirmation.
  4. Switch the flag off again.

## When something goes wrong

- **A courier booking has an unknown outcome.** Do not book again. In the shipment panel use *Search
  provider orders*, then record whether it was created.
- **GoCaby cancelled a booking.** Admins get a notification. Use *Cancel this booking* to release it,
  then *Compare couriers*.
- **Cancel says "not confirmed".** The booking still stands. Try again in a minute, then call GoCaby.
- **Weekly:** Providers & pricing → GoCaby → *Compare bookings with courier*, and settle each line.

- **Checkout problems with the gate on.** Delete `LOGISTICS_CHECKOUT_GATE`. Checkout returns to
  area prices immediately.
- **Logistics screens or APIs misbehaving.** Set `LOGISTICS_ENABLED=false`. Orders and payments
  carry on without logistics.
- **Never edit shipments, quotes or events in SQL.** Quotes, events, ledgers and invoice lines
  are insert-only by design. Correct them with a new entry.
