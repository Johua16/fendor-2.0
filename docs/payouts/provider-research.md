# Delayed vendor payout: payment provider research (14 Dec 2026)

**Question:** can Fendora collect the customer's payment at order confirmation and pay the vendor only
after delivery is independently verified, through a licensed provider, without Fendora running an
unlicensed escrow?

## Findings

| Option | Can it wait for delivery? | Notes |
| --- | --- | --- |
| Paystack Split Payments / subaccounts (default) | **No** | Paystack docs: split payments settle at the time of payment; "when the payment settles, Paystack pays each party's share into that party's bank account". No hold or escrow feature is documented. Not used. |
| Paystack subaccounts with *manual settlement* | Possibly | Third-party guidance (mctaba.com, not Paystack) says manual subaccount settlement is "not available by default" and must be enabled by Paystack support. **Unverified with Paystack.** Not used; would need Paystack's written confirmation. |
| **Paystack Transfers** (recommended) | **Yes** | Fendora receives the full payment as merchant (as today). After verified delivery, Fendora sends the vendor's share with `POST /transfer` from its Paystack balance to a verified `transfer recipient`. Needs: registered business (Fendora is RC 9980315), transfers enabled on the account, a funded Paystack balance, unique `reference` per transfer (safe retry), OTP or a **Transfer Approval URL**, webhooks `transfer.success / transfer.failed / transfer.reversed`, and `GET /transfer/verify/:reference`. `GET /bank/resolve` returns the account holder's name. |
| Manual bank transfer from Fendora's corporate account | Yes | Works today with no provider change. Finance sends the transfer in the bank app and records the bank reference. This is the pilot default in this build. |
| Flutterwave | Unclear | Flutterwave's current docs cover split payments/subaccounts and payouts (transfers). An "Escrow Payments" page exists only in the legacy v2 docs; not confirmed as available. Same Transfers pattern would work if Fendora activates Flutterwave payouts. |

Paystack transfer pricing (support.paystack.com, NGN): ₦10 up to ₦5,000; ₦25 for ₦5,001–₦50,000; ₦50 above ₦50,000; plus ₦50 stamp duty on transfers of ₦10,000 and above. Minimum ₦50, maximum ₦10,000,000 per transfer. These fees are borne by Fendora in this build (see commission-and-accounting.md).

**Answer:** Paystack (the provider already live for checkout) can support delayed vendor payout
through **Transfers**, not through split settlement. Before any live payout, Fendora must confirm
with Paystack in writing that this marketplace flow is acceptable on its account (see below).

## How this build uses it

- Customer payment: unchanged (Paystack checkout, verified server-side).
- At payment verification: commission and vendor earnings are **recorded** in Fendora's ledger. No transfer.
- After verified delivery + all checks: a payout is created, approved by the founder/finance officer, then either
  - **manual** (default): finance pays from the corporate bank account and records the bank reference; or
  - **Paystack Transfers** (`PAYOUT_AUTOMATED_TRANSFERS=true`, separate founder authorisation): one transfer per payout with reference `fdp-…`, confirmed by `GET /transfer/verify` (webhook bodies are never trusted on their own), and Paystack's Transfer Approval URL (`/api/payments/transfer-approval/paystack`) approves only transfers Fendora initiated, for the exact amount, to the verified recipient.
- Payout code is provider-independent (`payout-providers.ts`): manual, Paystack, and an in-memory sandbox for tests.

## Open items to confirm with Paystack (before `PAYOUT_PROVIDER_ARRANGEMENT_APPROVED=true`)

1. Transfers are enabled on the live Fendora Innovations Limited account, and the marketplace model (Fendora collects as merchant, pays vendors later for goods sold on its platform) is within Fendora's approved business category.
2. How the transfer balance is funded: top-up from the corporate account, or settlements retained in the Paystack balance. Any limits on how long funds may sit in the balance.
3. Whether Transfer Approval requests are signed like webhooks (this build rejects unsigned approval requests, which fails safe by blocking transfers; if they are not signed, switch to Paystack's documented IP allowlist).
4. OTP setting: keep OTP on for the pilot (each transfer finalised by the owner in the dashboard) or turn it off and rely on the Transfer Approval URL.
5. Chargeback/dispute webhooks (`charge.dispute.*`) are enabled for the account.

## Regulatory points for counsel (not legal advice)

- **Merchant of record vs. collecting agent.** If Fendora sells to the customer and buys from the vendor, holding the sale proceeds until delivery is ordinary merchant cash management. If Fendora collects *on behalf of* vendors, holding and paying out third-party funds can look like a payment or escrow service that the CBN regulates (payment service provider / payment solution service provider licensing). The agreement draft is written for the first model; counsel should confirm it, and the Terms of Sale should match.
- Customer funds are held by a licensed provider (Paystack) or Fendora's own corporate bank account; this build adds no custody, wallet or escrow product, and never pays interest on balances.
- NDPA 2023: bank account numbers are encrypted (AES-256-GCM, `OUTBOX_KEY`), only the last four digits are displayed, and acceptance IP/user agent are stored as contract evidence. Retention periods need confirmation.
- Tax: whether commission invoices need VAT and how withholding tax applies to vendor settlements is for Fendora's accountant.

Sources: [Paystack transfers (get started)](https://paystack.com/docs/v2/raw/disbursements/get-started.md) · [Paystack split payments](https://paystack.com/docs/v2/raw/payments/split-payments.md) · [Paystack transfer approval](https://paystack.com/docs/v2/disbursements/transfers/transfer-approval) · [Paystack transfers support (fees, limits, registered business)](https://support.paystack.com/hc/en-us/articles/360012276559-Transfers) · [mctaba: delayed settlement patterns (third party)](https://mctaba.com/learn/paystack/delayed-settlement-patterns-for-marketplaces) · [Flutterwave legacy escrow page](https://developer.flutterwave.com/v2.0/docs/escrow-payments)
