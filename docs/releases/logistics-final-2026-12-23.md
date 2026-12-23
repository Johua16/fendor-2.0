# Final logistics integration, 23 Dec 2026

Objective: finish courier infrastructure inside the marketplace with no new paid services:
JAM-Forte production readiness, GoApp/GoCaby multi-stop and signed webhooks, combined
multi-vendor deliveries, and one provider layer (JAM-Forte, GoCaby, GIG, manual).

## Shipped in this release

- JAM-Forte: verified API cancel, billing parser, invoice check and import of closed invoices
  (never pays), 10-minute status sync, generalised booking reconciliation. See
  `docs/handoffs/jamforte-integration.md` section 5c.
- GoCaby: `stops` array for multi-stop estimate/create, signed webhooks (`X-GoApp-*`), webhook
  management with `x-auth-token-key`, admin form. See `docs/handoffs/gocaby-integration.md` 5a.
- Combined deliveries: `docs/handoffs/delivery-bundles.md`.
- GIG Logistics added as a manual provider (inactive, no rate card, no terms).
- Migration `035-delivery-bundles.sql` (add-only).

## Flags after deploy (unchanged behaviour)

`LOGISTICS_BUNDLES` unset; GoCaby inactive, sandbox, paused, `GOCABY_BOOKINGS` unset; JAM-Forte
stays on the environment its API row says (sandbox until the live key is set).

## Deploy order (founder approval)

1. Merge the release PR into the pilot branch.
2. RDS snapshot `fendora-pre-035-2026-12-23`, then `npm run db:migrate` (035) **before** deploying.
3. Deploy from the deploy clone; check `/api/health`, `/api/ready`, admin Logistics.

## Remaining requirements

- JAM-Forte live: `JAMFORTE_API_KEY`, live `JAMFORTE_MERCHANT_ID` if different,
  `JAMFORTE_ENVIRONMENT=live`, switch the API row to live, *Check account*, *Register webhook*.
  Contract rates loaded on their side (sandbox quotes default pricing).
- GoCaby live: production Vendor ID (`GOCABY_VENDOR_ID`), `GOCABY_API_TOKEN`,
  `GOCABY_WEBHOOK_TOKEN`, then signed webhook setup, readiness items and one approved test parcel.
- GIG: no API documentation, credentials, coverage, rates or terms have been received. Needed:
  API docs (quote, create, track, cancel, webhooks and their signature), sandbox and live keys,
  Abuja coverage and zones, rate card, declared-value and claims terms, invoicing cycle. Until then
  GIG can only be used as a manual courier once an admin activates it with a rate card.
- Bundles: founder decision to set `LOGISTICS_BUNDLES=true` after a sandbox trial.

## Rollback

Pause the courier or unset the flag (instant). Code: `wrangler rollback` to the previous version.
Migration 035 is add-only and can stay.
