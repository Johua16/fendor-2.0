# Combined deliveries (multi-vendor gift bundles)

Status: built 23 Dec 2026, **off** (`LOGISTICS_BUNDLES` unset). Needs migration 035.

## What it does

A customer sending several gifts from different vendors to **one recipient** can ask for them to
travel together. Each gift stays its own order, payment, vendor confirmation, reservation, parcel
checklist and payout. Only the delivery fee is shared.

1. Customer: on the order request page, after 2 to 5 requests succeed, *Deliver these gifts together*.
   Also allowed later from the orders list while nothing is paid. The delivery details must be
   identical (zone, recipient name, address, last 10 phone digits, delivery mode).
2. Vendors confirm stock as usual. Checkout for a bundled order waits (`BUNDLE_QUOTE_PENDING`)
   instead of charging the flat zone fee for each order.
3. Admin > Logistics > *Combined deliveries*: price the trip with one courier, either
   - **estimate**: a live multi-stop estimate from a courier whose API supports it (GoCaby today),
     compared with the separate legs; refused if not cheaper unless the admin says why; or
   - **confirmed**: a price the courier confirmed in writing (e.g. JAM-Forte in WhatsApp), with its
     reference. Never an invented consolidated price.
   The total (default: the courier cost) is split into equal shares, remainder on the first order.
   Each order gets a provider-accepted shipment quote for its share; the price holds 1 to 72 hours.
4. Checkout shows each order's share and the full combined fee. Payment re-checks that the
   accepted quote is still the bundle's current price (`BUNDLE_QUOTE_CHANGED` otherwise).
5. Booking: only from the lead shipment, only once **every** order is paid and its parcel is ready.
   With a multi-stop API (GoCaby), one booking carries every pickup; the other shipments get the
   same booking reference. JAM-Forte's API books one pickup only, so a JAM-Forte combined trip is
   booked manually and recorded per shipment. Cancelling the lead booking reopens the trip.
6. Fallback: admin *Split* (or the customer's *Deliver separately instead* before paying) returns
   each unpaid order to its own delivery price. A paid order keeps the price it paid.

## Privacy

Vendors never see the other vendors, the bundle, or the recipient beyond what they already see for
their own order. Couriers get the recipient only as the final stop. Customers never see the
courier's cost.

## Turning it off

Unset `LOGISTICS_BUNDLES`. Bundles already priced keep working for orders in flight because their
quotes are ordinary shipment quotes; new bundles cannot be created. Migration 035 is add-only.
