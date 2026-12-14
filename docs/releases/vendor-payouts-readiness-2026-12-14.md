# Vendor commissions and delivery-verified payouts: readiness (14 Dec 2026)

**Status:** built and tested in pull requests; **not merged, not migrated, not deployed, no flag set, no money moved, no legal terms published.**

## Objective
Customers pay when the order is confirmed; vendors are paid only after delivery is independently verified. Fendora's commission (10% for ₦1,000–₦100,000, 3% above ₦100,000) and the vendor's earnings are recorded at payment verification, and paid out later under founder/finance approval.

## Gates before the first real vendor payment
See the checklist at the end of `docs/payouts/runbook.md`.

## Founder decisions needed
1. Products under ₦1,000: what commission rate (currently held, unpaid).
2. The jump above ₦100,000 (keep as directed, or switch to a smoother structure): see `docs/payouts/commission-and-accounting.md`.
3. Tier by unit price (built) or by order-line total.
4. Packaging and delivery fees stay with Fendora (built), or packaging goes to vendors who wrap.
5. Paystack processing and transfer fees borne by Fendora (built) or passed on.
6. Release period after verified delivery (48 hours built).
7. Four-eyes rule (on by default): who the second operator/approver is; set `PAYOUT_APPROVER_IDS`.
8. Recovery of vendor-caused refunds after payout by deduction from later payouts (built, disclosed) or absorbed by Fendora.
9. Manual corporate bank transfers for the pilot (default) vs Paystack Transfers later.
10. Whether vendors must accept the agreement at registration or only before their first payout (built: before payout, in Settings).

## Outstanding approvals (outside the code)
- Paystack: transfers enabled on the live account, marketplace flow confirmed, balance funding, OTP / Transfer Approval URL, dispute webhooks.
- Counsel: Vendor Marketplace Agreement v1 and Vendor Settlement Policy drafts; merchant-of-record vs collecting-agent analysis (CBN); NDPA retention; FCCPA fairness of recovery clause.
- Accountant: VAT on commission, withholding tax on settlements, reconciliation sign-off.
