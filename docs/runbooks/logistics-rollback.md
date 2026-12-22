# Logistics: enable, pilot and roll back

Daily work is in `logistics-operations.md`; readiness and open decisions in
`docs/releases/logistics-pilot-readiness-2026-12-10.md`.

## Before enabling (founder approval for each production step)

1. Take an RDS snapshot in the AWS console (`fendora-pre-022-YYYY-MM-DD`).
2. Apply migrations with `npm run db:migrate` through the usual SSM tunnel
   (see `deployment-and-migrations.md`). 022 is add-only: new tables, one trigger
   function, and seed rows for two **inactive** providers. 023 adds the preparation
   tables and widens the `uploads.purpose` check to allow `parcel` (existing rows unaffected;
   if the constraint name differs in production the migration stops and rolls back).
   024 adds four nullable/defaulted delivery-code columns to `shipments`. 025 adds the charge,
   incident and invoice tables (new tables only; ledger and invoice lines are insert-only).
   026 adds legal holds, a purge log and two nullable `purged_at` columns (nothing is deleted).
3. Deploy the Worker with `LOGISTICS_ENABLED` unset. Behaviour is unchanged.

## Pilot

1. Set `LOGISTICS_ENABLED=true` on the Worker (a Var; no code change).
2. In the admin APIs/screens: confirm or edit JAM-Forte terms, activate the rate card,
   activate the provider, map delivery areas to zones.
3. Open a shipment for each pilot order. Checkout is not gated: customers still pay the
   existing area price. Shipments opened after payment are quoted and provider-accepted
   before dispatch without touching the customer's price.
4. With the flag on, the customer delivery form also asks for a landmark, delivery type
   (standard, scheduled, surprise), who the rider calls, and recipient photo consent; and the
   order page shows the courier status and a 6-digit delivery code once a rider is booked.
5. `LOGISTICS_CHECKOUT_GATE` stays unset until the founder approves. With it set (and
   `LOGISTICS_ENABLED=true`): asking for a checkout total opens a shipment with
   `LOGISTICS_DEFAULT_PROVIDER` (or the only active provider) and answers "confirming the
   delivery price" until an admin quotes it and records the provider's acceptance. The total
   then uses that confirmed price instead of the area's flat fee, and accepting the total and
   starting payment both re-check that the price is still current and unexpired. Payment that
   has already been taken is never refused: the shipment moves to paid, and if its price had
   lapsed an admin records a post-payment quote before dispatch.

## Roll back

- **One courier only:** pause it in Providers & pricing, or unset `GOCABY_BOOKINGS` (GoCaby) or
  `LOGISTICS_API_BOOKINGS` (all couriers). Booked parcels are still tracked.

- **Gate only:** delete `LOGISTICS_CHECKOUT_GATE`. Checkout goes back to area prices at once;
  open shipments keep working and are quoted after payment.
- **Fast:** set `LOGISTICS_ENABLED=false` (or delete the Var). All logistics routes answer
  404. Orders, checkout and payments never depended on the logistics tables.
- **Code:** roll the Worker back to the previous version (`wrangler rollback <id>`). The
  previous code ignores the new tables, so no schema change is needed.
- **Schema:** do not drop the tables; they hold audit history (quotes and custody events are
  insert-only by design). Removing them would be a destructive operation and needs explicit
  founder approval plus a fresh snapshot.
