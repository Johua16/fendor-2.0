# Vendor commission and accounting rules

Founder directive, 14 Dec 2026. Implemented in `apps/web/src/lib/server/commission.ts` (pure) and
seeded as commission schedule **version 1** by migration 027 (approval: `founder_directive`).

## Commission

| Product price (per unit) | Fendora commission |
| --- | --- |
| below ₦1,000 | **no rate: held until the founder decides** |
| ₦1,000 – ₦100,000 inclusive | 10% |
| above ₦100,000 | 3% |

- Integer kobo throughout. Rates in basis points. Commission per unit = `round_half_up(unit × bps / 10,000)`.
- The tier is chosen by the **price of each product unit** (a "product sale"), not by the order total. 2 × ₦60,000 is two 10% sales (₦12,000), not one ₦120,000 sale at 3%. *Founder to confirm.*
- If a base does not divide evenly by quantity, the remainder kobo are spread one per unit (deterministic).
- Schedules are versioned and frozen (database trigger). Each earning stores the schedule id/version and the full calculation; a later schedule never changes a past sale.

### The discontinuity above ₦100,000 (for founder review; not changed)

| Price | Fendora | Vendor |
| --- | ---: | ---: |
| ₦92,800 | ₦9,280 | ₦83,520 |
| ₦100,000 | ₦10,000 | ₦90,000 |
| ₦100,000.01 | ₦3,000 | ₦97,000.01 |
| ₦150,000 | ₦4,500 | ₦145,500 |
| ₦333,334 | ₦10,000 | ₦323,334 |

Consequences:
1. One kobo above ₦100,000 cuts Fendora's fee by ₦7,000 (70%) and raises the vendor's take by ₦7,000.
2. Any price from ₦100,000.01 pays the vendor more than **every** price up to ₦100,000, so vendors pricing at ₦93,000–₦100,000 have a strong reason to reprice to just over ₦100,000. Expect clustering at ₦100,001–₦105,000.
3. Fendora earns less on every product from ₦100,000.01 to ₦333,333 than on a ₦100,000 product.
4. Vendor-funded discounts can move a product across the line in either direction (e.g. ₦105,000 with a 10% vendor promo is charged 10% on ₦94,500).

Alternatives the founder could consider (none implemented): marginal bands (10% of the first ₦100,000 + 3% above), a minimum fee above ₦100,000 (e.g. the greater of 3% or ₦10,000), or a stepped taper (e.g. 10% → 7% → 5% → 3%).

## What commission is charged on

The **final agreed product selling price** only. Never on delivery, packaging, gift wrap, taxes or other itemised charges.

| Item | Rule |
| --- | --- |
| Vendor-funded flash sale | Sale price is the agreed price; commission on the sale price. |
| Fendora-funded flash sale | Agreed price = list price; Fendora pays the difference (`promo_subsidy_expense`); commission on list price; vendor earnings unchanged. |
| Vendor-funded promo code | Reduces the agreed price; commission on the reduced price. |
| Fendora-funded promo code | Fendora pays the subsidy; commission on the vendor's full price; vendor earnings unchanged. |
| Packaging + delivery | Kept by Fendora (`fulfilment_revenue`) to pay for those services. **Founder to confirm** (if vendors do gift wrap, they may expect the packaging fee). |
| Paystack processing fees | Borne by Fendora; not deducted from vendors. **Founder to confirm.** |
| Paystack transfer fees + stamp duty | Borne by Fendora. **Founder to confirm.** |
| Products below ₦1,000 | Earnings recorded with `calculation_status = rate_undecided`; payout blocked until a new schedule version covers them. |

## Ledger (double entry, append-only)

Debits positive, credits negative; every journal sums to zero (checked at commit). Accounts:
`customer_receipts`, `vendor_payable`, `commission_revenue`, `promo_subsidy_expense`, `fulfilment_revenue`,
`payouts_in_transit`, `payout_bank`, `refunds_paid`, `fendora_loss`, `vendor_recovery_receivable`.

| Event | Journal |
| --- | --- |
| Payment verified | Dr receipts (customer total) + Dr promo subsidy / Cr vendor payable (earnings) + Cr commission + Cr fulfilment |
| Payout committed (manual approval or automated initiation) | Dr vendor payable (+ Cr recovery receivable for offsets) / Cr payouts in transit |
| Payout paid | Dr payouts in transit / Cr payout bank |
| Payout failed/cancelled after commitment | reverses the in-transit journal |
| Payout reversed by the bank | Dr payout bank / Cr vendor payable (vendor is owed again) |
| Whole order cancelled/refunded before payout | reverses what is left of the accrual; receipts become refunds paid |
| Partial refund, vendor's fault, before payout | commission recalculated on the reduced price: Dr vendor payable + Dr commission / Cr refunds paid |
| Partial refund, vendor's fault, after payout | same, but Dr recovery receivable: an **open, disclosed** adjustment on the vendor statement, netted only against a later payout or waived. Never a bank debit. |
| Refund borne by Fendora (courier fault etc.) | Dr Fendora loss / Cr refunds paid |
| Packaging/delivery refund | Dr fulfilment revenue / Cr refunds paid |
| Overpayment returned | no ledger effect on the vendor; recorded on the earning as excess |

Refund money and payout money cannot be spent twice: a refund is refused while a payout for that order
is pending/approved/processing; a refund after payout needs an explicit acknowledgement and then shows
as refund exposure until an administrator allocates it; a payout is refused while any recorded refund
is unallocated, a remedy is open, or a dispute/chargeback hold is open.
