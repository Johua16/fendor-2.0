# Vendor Marketplace Agreement and Commission Schedule: version 1 (DRAFT)

> **Status: DRAFT FOR LEGAL REVIEW. Not approved, not published, not binding.**
> Prepared 14 Dec 2026 for review by Fendora's Nigerian counsel and the founder. Vendors can only accept a
> version an administrator has published in the app (typed confirmation + legal review reference). The text
> between the lines below is byte-for-byte what is published and hashed (SHA-256); the app source is
> `apps/web/src/lib/legal/vendor-agreement-draft.ts` and a test keeps them identical.
>
> **Points for counsel:** see the review notes at the end.

## Plain-language summary shown to vendors

- Fendora keeps 10% of each product price from ₦1,000 up to ₦100,000, and 3% of each product price above ₦100,000.
- You are paid after the gift is delivered and the delivery is independently confirmed, not when the customer pays.
- Payouts go only to a bank account in your or your business’s name that Fendora has verified.
- Payouts can be held while a refund, chargeback, dispute or fraud check is open.
- Fendora never asks for your banking password, PIN or one-time code.

## Agreement text

```text
VENDOR MARKETPLACE AGREEMENT AND COMMISSION SCHEDULE (VERSION 1)
Fendora Innovations Limited (RC 9980315), trading as Fendora ("Fendora"), and the vendor accepting this agreement ("you").

1. COMMISSION
1.1 For each completed product sale through Fendora, Fendora charges a commission on the final agreed product selling price of each product unit:
    (a) ₦1,000 to ₦100,000 inclusive: 10% of the product price;
    (b) above ₦100,000: 3% of the product price.
1.2 Examples: ₦10,000 product: Fendora ₦1,000, you ₦9,000. ₦100,000 product: Fendora ₦10,000, you ₦90,000. ₦150,000 product: Fendora ₦4,500, you ₦145,500.
1.3 The rate is set by the price of each product unit, not by the order total. The rate applies to the whole price of that unit; it is not calculated in bands.
1.4 Products priced below ₦1,000 have no published commission rate. Fendora will tell you the applicable rate before such a sale is paid out; until then the earnings from that sale are held.
1.5 Commission is calculated in kobo and rounded to the nearest kobo (half a kobo rounds up) for each product unit.

2. WHAT COMMISSION IS CHARGED ON
2.1 Commission applies to the final agreed product selling price only. It does not apply to delivery, packaging, gift wrapping, taxes or any other separately itemised charge. Those charges are collected and kept by Fendora to pay for those services.
2.2 Discounts you fund (your own promo codes and flash sales) lower the agreed selling price, and commission is charged on the lower price.
2.3 Discounts Fendora funds do not reduce your earnings: Fendora pays the discount and charges commission on your agreed price.
2.4 Card and payment processing fees charged by Fendora's payment provider are paid by Fendora and are not deducted from your earnings, unless Fendora gives you notice of a change under clause 8.

3. WHEN YOU ARE PAID
3.1 The customer pays Fendora when the order is confirmed. At that time Fendora records your earnings and its commission. Your earnings are not paid at that time.
3.2 Your earnings become payable only after the gift has been delivered and the delivery has been independently verified by Fendora (for example by the recipient's delivery code, the recipient's signature, or another documented check approved by an authorised Fendora officer). A rider's or courier's report alone is not verification.
3.3 After verification Fendora may wait a short release period (currently up to 48 hours) before paying, to allow for delivery problems to be reported.
3.4 Payouts are made by bank transfer through Fendora's licensed payment provider or Fendora's bank. During the pilot every payout is approved by Fendora's founder or finance officer. Payment timing depends on the provider and the banking system; Fendora is not responsible for delays caused by them, and will tell you if a payout fails.

4. HOLDS, REFUNDS, CHARGEBACKS AND DISPUTES
4.1 Fendora may hold a payout while a refund, cancellation, return, chargeback, payment dispute, fraud check or payment mismatch on the order is open.
4.2 If an order is cancelled or fully refunded before you are paid, you earn nothing for it and Fendora charges no commission on it.
4.3 If part of an order is refunded because of your fault (for example a wrong, damaged or missing item you supplied), your earnings and Fendora's commission are recalculated on the reduced price. If the refund is Fendora's or the courier's fault, your earnings are not reduced.
4.4 If a refund or chargeback that is your responsibility happens after you have been paid, Fendora will show the amount on your statement as an adjustment with the reason, and may deduct it from your future payouts. Fendora will never take money from your bank account and will never create a balance against you without showing it to you.

5. YOUR PAYOUT BANK ACCOUNT
5.1 You must give a Nigerian bank account held in your own name or your registered business's name. Fendora checks the account holder's name with the bank and checks it against your verified identity before any payout.
5.2 If you change your bank account, payouts pause until the new account is verified.
5.3 Fendora will never ask for your internet banking password, PIN, OTP or card details. Do not share them with anyone claiming to be Fendora.

6. RECORDS AND STATEMENTS
6.1 Fendora keeps a record of every sale, commission, adjustment and payout and reconciles them with its payment provider's records. You can see and download your statement in your vendor dashboard.
6.2 If you believe a statement is wrong, tell Fendora support within 30 days with the order reference.

7. IDENTITY AND COMPLIANCE
7.1 Payouts are only made once your vendor account is approved, your identity or business documents are verified, you have accepted this agreement, and your bank account is verified.

8. CHANGES
8.1 Fendora may change the commission or these terms by giving you notice in your dashboard and by email. A change applies only to sales paid after the change takes effect and after you accept the new version. Sales already paid keep the terms in force when the customer paid.

9. GENERAL
9.1 This agreement is governed by the laws of the Federal Republic of Nigeria. It adds to Fendora's Vendor Terms and Settlement Policy.
```

## Review notes

- Counsel to confirm the merchant-of-record wording (clause 3.1 and 9.1) matches Fendora's Terms of Sale.
- Clause 1.3 deliberately keeps the founder's whole-price rate (not banded). The commercial effect of the jump above ₦100,000 is explained in `docs/payouts/commission-and-accounting.md`.
- Clause 1.4 (below ₦1,000) awaits a founder decision on the rate.
- Clause 2.1 says packaging/delivery are kept by Fendora; clause 2.4 says processing fees are Fendora's. Both need founder confirmation.
- Clause 3.3 release period (48 hours) and clause 6.2 (30 days) are placeholders.
- Clause 4.4 (deducting post-payout refunds from future payouts) needs counsel's view on enforceability.
- The published version is stored with its SHA-256; each acceptance records vendor id, version, hash, commission schedule version, name, business name, time, IP address and browser. Acceptances cannot be edited or deleted.
- The current public page `/policies/vendor-agreement` is unchanged by this work.
