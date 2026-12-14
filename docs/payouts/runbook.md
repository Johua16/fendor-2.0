# Vendor payouts: operations runbook

Everything here is **off by default** and nothing in this build has been applied to production.
Production steps (snapshot, migration, deploy, any flag) need the founder's express approval.

## Switches (all unset = off)

| Flag | Effect |
| --- | --- |
| `PAYOUT_LEDGER_ENABLED=true` | Records commission/earnings at payment verification, tracks earning states, runs the worker sweep, accepts transfer/dispute webhooks. Moves no money. |
| `PAYOUTS_ENABLED=true` + `PAYOUT_PROVIDER_ARRANGEMENT_APPROVED=true` + `PAYOUT_APPROVER_IDS=<founder/finance ids>` | Allows payouts to be created and approved. Manual bank transfers by default. |
| `PAYOUT_AUTOMATED_TRANSFERS=true` | Approved payouts are sent by Paystack Transfers. Separate founder authorisation, after Paystack confirmation. |
| `PAYOUT_FOUR_EYES=false` | Only if Fendora has a single operator; otherwise leave on. |
| `PAYOUT_RELEASE_HOURS` | Waiting time after verified delivery (default 48). |

## Go-live sequence (each step needs founder approval)

1. Review and merge the payout PRs (do not merge the release PR).
2. Take a manual RDS snapshot in the AWS console (`fendora-pre-027-YYYY-MM-DD`).
3. Apply migration 027 (`npm run db:migrate` through the SSM tunnel). It is additive: new tables, triggers and the version-1 commission schedule. `payout_settings.ledger_started_at` is written the first time the app runs with `PAYOUT_LEDGER_ENABLED=true` (not at apply time); orders paid before that moment, including any paid while the switch was off, stay outside the ledger and must keep being settled by hand. This build can be deployed before 027 is applied: with the ledger switch off, vendors see the existing Payments page and no payout table is touched.
4. Deploy the Worker with no payout flags. Check `/api/ready`, checkout, an order page, `/admin/payouts` (reads only).
5. Set `PAYOUT_LEDGER_ENABLED=true` (Worker var). From now on paid orders get earnings records. Watch `/admin/payouts` → Reconciliation: trial balance 0, no issues.
6. Counsel and founder approve the agreement text; set `PAYOUT_APPROVER_IDS`; an approver publishes version 1 in Admin → Payouts → Agreement (typed `PUBLISH VERSION 1` + legal review reference). Vendors then accept it and add bank details in Settings.
7. Verify vendor bank accounts (Admin → Payouts → Bank accounts).
8. Paystack confirms the arrangement in writing → set `PAYOUT_PROVIDER_ARRANGEMENT_APPROVED=true` and `PAYOUTS_ENABLED=true`.
9. First payout: a small real order, verified delivery, manual payout approved by the founder, transfer sent from the corporate account, bank reference recorded, reconciliation clean.
10. Only later, and separately: `PAYOUT_AUTOMATED_TRANSFERS=true`, Paystack Transfer Approval URL set to `https://fendoraworld.com/api/payments/transfer-approval/paystack`, transfer webhooks confirmed.

## Manual delivery verification (logistics off, or order without a shipment)

A rider/vendor/courier "delivered" report is never enough.

1. The order must already be marked **delivered** with an approved proof upload (existing fulfilment step).
2. A **different** operator (four-eyes) opens Admin → Payouts → Earnings → *Verify delivery* and records one of:
   - recipient signature (photo of the signed slip),
   - recipient confirmed by phone call (call log screenshot + note of who answered),
   - customer/sender confirmed (chat screenshot),
   - documented exception (evidence + explicit authorised approval tick + reason).
3. Tick "I checked the evidence myself". The record is append-only.
4. Surprise gifts: confirm with the **sender** or by the delivery code/signature; never reveal the sender to the recipient. Recipient photos only with the sender's recorded consent.

With logistics on, delivery is verified in the Logistics centre (delivery code, signature, or approved exception); the payout ledger follows that automatically.

## Paying vendors (pilot: manual)

1. Admin → Payouts → *Ready to pay*: create a payout for a vendor (all their eligible earnings, minus any open disclosed recoveries).
2. The founder/finance approver opens it, checks the amount, ticks "funds are in the settlement account", approves. Every requirement is re-checked at this moment.
3. Send the bank transfer from the corporate account to the vendor's verified account (bank and last 4 digits shown). Never use any other account details.
4. Record it as paid with the bank's transfer reference. If the transfer failed, mark it failed with the reason.

Automated mode: approval sends the transfer immediately. If Paystack does not answer, the payout stays *processing*: **do not resend**. Use *Check with provider* (reconcile), which looks the transfer up by its reference. The worker also reconciles processing transfers every 15 minutes.

## Failures, reversals, refunds and disputes

- **Failed transfer:** earnings show *payout failed*. Find out why, check the bank details, then *Clear for retry* and create a new payout (new reference).
- **Reversed transfer:** the vendor is owed again (ledger restored); handle as a failure.
- **Refund before payout:** record the real refund as today; then *Allocate refund* on the earning: excess / packaging+delivery / product, and for product who bears it (vendor's fault → commission recalculated; Fendora/courier fault → Fendora loss).
- **Refund after payout:** the refund screen asks for an explicit acknowledgement. Allocate it; if it is the vendor's fault it becomes a disclosed recovery shown on their statement, netted against their next payout or waived. Never debit the vendor's bank account.
- **Chargeback/dispute:** Paystack dispute webhooks open a chargeback hold automatically; operators can open dispute/fraud/manual holds. Fraud and chargeback holds must be released by a second operator.
- A refund is refused while a payout for that order is in flight.

## Manual reconciliation (weekly, and before/after every payout batch)

1. Admin → Payouts → Reconciliation must show: trial balance **0**, *payouts match ledger* **yes**, and no issues (unbalanced journals, paid orders without earnings, vendor payable drift, payouts processing over a day, refunds after payout, amount mismatches, failed webhooks).
2. Download the ledger CSV. Match `payout_bank` lines to the corporate bank statement / Paystack Transfers list by reference (`FDP-…`).
3. Match `customer_receipts` totals to Paystack settlements for the period (Paystack fees appear on the settlement report and are Fendora's cost).
4. Investigate any difference before the next payout. Never edit ledger rows: correct with a new allocation, hold or adjustment.

## Rollback

- **Stop all payouts immediately:** unset `PAYOUTS_ENABLED` (or `PAYOUT_PROVIDER_ARRANGEMENT_APPROVED`). Nothing can be created, approved or sent; processing transfers can still be reconciled.
- **Stop automated transfers only:** unset `PAYOUT_AUTOMATED_TRANSFERS`; the approval URL then rejects every request.
- **Stop the ledger:** unset `PAYOUT_LEDGER_ENABLED`; payments keep working; the sweep backfills when switched back on.
- **Code rollback:** redeploy the previous Worker version. Migration 027 is additive and can stay; never drop its tables (financial records).
- Checkout and customer payment verification never depend on payouts: the ledger hook runs inside a savepoint and cannot fail a payment.

## Readiness checklist before the first real vendor payment

- [ ] PRs reviewed and merged by the founder; migration 027 applied after a snapshot; Worker deployed.
- [ ] Counsel reviewed and approved the Vendor Marketplace Agreement + Settlement Policy; founder decisions recorded (see release note).
- [ ] Agreement version 1 published; the vendor accepted it.
- [ ] Vendor identity document approved; bank account resolved by the bank, name matched, verified by an operator who is not the vendor.
- [ ] Paystack written confirmation of the arrangement (or decision to use manual corporate bank transfers only) → `PAYOUT_PROVIDER_ARRANGEMENT_APPROVED=true`.
- [ ] `PAYOUT_APPROVER_IDS` set to the founder (and finance officer); four-eyes decision made.
- [ ] Order paid, delivered, delivery independently verified, release window passed, no refund/dispute/hold.
- [ ] Reconciliation clean before and after; bank reference recorded; vendor statement shows the payout.
