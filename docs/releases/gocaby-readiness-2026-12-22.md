# GoCaby readiness report (22 Dec 2026)

**Status: code complete, nothing deployed, live bookings locked.** Detail and activation steps:
`docs/handoffs/gocaby-integration.md`.

| Objective | Status |
| --- | --- |
| Reuse the logistics engine, checkout, email and dashboards | Done. Payment code is unchanged; checkout only gained a rule for which courier to start with when several are active. |
| Estimate, create, track, cancel, list, sync, webhook, reconcile | Done |
| Compare couriers, recommend, admin override | Done |
| Combined pickup route | Estimate and comparison only; booking off until GoCaby confirms it |
| Closer vendors | Done, off by default (`LOGISTICS_NEARBY_VENDORS`) |
| Customer, vendor and admin screens | Done |
| Live bookings | **Blocked**: no production Vendor ID, coverage or billing agreement |

Gates before deploy: founder approval, RDS snapshot, migration 033 before the new Worker.
Gates before live bookings: section 5 of the handover, then the controlled test.
