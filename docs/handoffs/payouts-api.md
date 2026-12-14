# Vendor earnings and payouts API

Owner: `apps/web/src/lib/server/http-payouts.ts` (route list in the file header), services in
`payouts.ts`, `payout-ledger.ts`, `commission.ts`, `payout-providers.ts`. Migration `027-vendor-payouts.sql`.

- All routes are same-origin JSON (`POST` needs the site `Origin`), session-authenticated, role-checked on the server.
- Vendor routes (`/api/vendor/payouts/*`) only ever return the vendor's own data, bank name and **last four digits**; never full account numbers, customer details, other vendors or internal ledger lines.
- Admin routes (`/api/admin/payouts/*`) never return full account numbers either; the number is sealed with `OUTBOX_KEY` and only decrypted server-side to create a Paystack transfer recipient.
- Money steps (`payouts`, `approve`, `paid`, `retry`) refuse unless `PAYOUTS_ENABLED` and `PAYOUT_PROVIDER_ARRANGEMENT_APPROVED` are `true`; approvals and agreement publishing also need the caller in `PAYOUT_APPROVER_IDS`.
- Provider endpoints: `POST /api/payments/webhooks/paystack` now also accepts `transfer.*` and `charge.dispute.*` events (signature-checked, stored once, confirmed with Paystack by reference); `POST /api/payments/transfer-approval/paystack` is Paystack's Transfer Approval URL (answers 400 unless `PAYOUT_AUTOMATED_TRANSFERS=true` and the request matches a processing payout exactly).
- Error codes worth handling in the UI: `PAYOUTS_DISABLED`, `PROVIDER_ARRANGEMENT_UNCONFIRMED`, `NOT_PAYOUT_APPROVER`, `FOUR_EYES`, `PAYOUT_NOT_ELIGIBLE`, `NOTHING_ELIGIBLE`, `BANK_ACCOUNT_CHANGED`, `AGREEMENT_CHANGED`, `PAYOUT_IN_PROGRESS`, `VENDOR_ALREADY_PAID`, `INSUFFICIENT_SETTLEMENT_FUNDS`.
- Existing endpoint change: admin `record-refund` accepts an optional `payoutAcknowledged: true` (required once the vendor has been paid for that order).
