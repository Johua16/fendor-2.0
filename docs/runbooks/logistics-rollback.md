# Logistics: enable, pilot and roll back

## Before enabling (founder approval for each production step)

1. Take an RDS snapshot in the AWS console (`fendora-pre-022-YYYY-MM-DD`).
2. Apply migrations with `npm run db:migrate` through the usual SSM tunnel
   (see `deployment-and-migrations.md`). 022 is add-only: new tables, one trigger
   function, and seed rows for two **inactive** providers. 023 adds the preparation
   tables and widens the `uploads.purpose` check to allow `parcel` (existing rows unaffected;
   if the constraint name differs in production the migration stops and rolls back).
3. Deploy the Worker with `LOGISTICS_ENABLED` unset. Behaviour is unchanged.

## Pilot

1. Set `LOGISTICS_ENABLED=true` on the Worker (a Var; no code change).
2. In the admin APIs/screens: confirm or edit JAM-Forte terms, activate the rate card,
   activate the provider, map delivery areas to zones.
3. Open a shipment for each pilot order. Checkout is not gated: customers still pay the
   existing area price. Shipments opened after payment are quoted and provider-accepted
   before dispatch without touching the customer's price.
4. `LOGISTICS_CHECKOUT_GATE` stays unset until the founder approves (PR 4).

## Roll back

- **Fast:** set `LOGISTICS_ENABLED=false` (or delete the Var). All logistics routes answer
  404. Orders, checkout and payments never depended on the logistics tables.
- **Code:** roll the Worker back to the previous version (`wrangler rollback <id>`). The
  previous code ignores the new tables, so no schema change is needed.
- **Schema:** do not drop the tables; they hold audit history (quotes and custody events are
  insert-only by design). Removing them would be a destructive operation and needs explicit
  founder approval plus a fresh snapshot.
