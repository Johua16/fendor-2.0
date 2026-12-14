// DRAFT FOR LEGAL REVIEW: NOT APPROVED, NOT PUBLISHED.
// Vendor Marketplace Agreement and Commission Schedule, based on Fendora's Legal, Trust & Governance
// Review Pack v0.9 (14 Dec 2026, document 03), with Schedule 2 filled in from how payouts actually
// work in this app. An administrator can publish it as version 1 only after the open decisions below
// are resolved (empty list), counsel has reviewed it, and the founder/finance approver types the
// confirmation. Publishing stores this exact body and its SHA-256; vendors accept that stored version.
// Changing this file after publication does not change what any vendor accepted: publish a new version.
// The same text is in docs/legal/vendor-marketplace-agreement-v1-DRAFT.md for review.

export const AGREEMENT_DRAFT_VERSION = 1;
export const AGREEMENT_DRAFT_TITLE = 'Vendor Marketplace Agreement and Commission Schedule';

/** Decisions the review pack leaves to the founder, counsel or tax adviser. Publishing is refused
 * until this list is empty: remove an item only when the decision is recorded (and the text updated). */
export const AGREEMENT_DRAFT_OPEN_DECISIONS: string[] = [
  'Founder: confirm commission is earned per completed item sale (not per listing) and keep or redesign the ₦100,000 fee cliff.',
  'Founder: set the commission for products priced below ₦1,000 (Schedule 1 currently says "to be approved").',
  'Founder: approve Schedule 2 settlement terms (48-hour release, pilot approval of each payout, Fendora bears processing fees, 30-day statement disputes, refund set-off after payout).',
  'Board/CEO: confirm the authorised signatory for vendor dispute settlements (Schedule 2(j)).',
  'Nigerian tax adviser: confirm VAT/withholding treatment of commission and vendor settlements (Schedule 2(h)).',
  'Nigerian counsel: review the final agreement, clickwrap wording and record format.',
];

/** Plain-language fee summary shown directly above the accept checkbox (review pack document 11, step 3). */
export const AGREEMENT_DRAFT_SUMMARY = [
  'For each successfully completed product sale, Fendora deducts 10% of the item selling price from ₦1,000 to ₦100,000 (inclusive) and 3% of the entire item selling price above ₦100,000. A different policy for items below ₦1,000 has not yet been adopted.',
  'Commission is calculated on each entire product selling price, not only on the amount above ₦100,000. It does not apply to separately displayed delivery or packaging charges.',
  'You are paid after the gift is delivered and the delivery is independently confirmed, not when the customer pays.',
  'Payouts go only to a bank account in your or your business’s name that Fendora has verified, and can be held while a refund, chargeback, dispute or fraud check is open.',
  'Fendora never asks for your banking password, PIN or one-time code.',
];

/** The exact words next to the checkbox. Stored with every acceptance. */
export function agreementAcceptanceText(version: number) {
  return `I confirm I am authorised to act for this vendor and I accept Fendora's Vendor Marketplace Agreement and Commission Schedule (version ${version}). I understand the 10% / 3% commission rates on completed sales.`;
}

export const AGREEMENT_DRAFT_BODY = `VENDOR MARKETPLACE AGREEMENT AND COMMISSION SCHEDULE (VERSION 1)

Fendora Innovations Limited (RC 9980315), 15 Ohafia Road, Kubwa, FCT, Nigeria ("Fendora"), and the approved marketplace seller accepting this agreement ("Vendor").

This Agreement becomes binding when the Vendor, through an authorised representative, affirmatively accepts this version and Fendora approves the Vendor account. Mandatory law prevails over conflicting language.

1. PARTIES, APPLICATION AND DEFINITIONS
"Fendora" means Fendora Innovations Limited, 15 Ohafia Road, Kubwa, FCT, Nigeria; website fendoraworld.com; email officialfendora@gmail.com. "Vendor" means the person or duly registered business operating the approved store. "Product Price" means the per-unit selling price actually agreed and paid for the goods, after vendor-funded discounts, excluding separately itemised delivery, packaging and applicable taxes. "Completed Sale" means an order paid and subsequently fulfilled with handover accepted or delivery verified, excluding cancelled, refunded, fraud-affected or reversed sales. "Commission" means the platform fee described in Schedule 1. "Settlement" means net funds payable after permitted deductions. The order record, acceptance log and versioned fee schedule form part of the transaction evidence.

2. APPOINTMENT; INDEPENDENT BUSINESSES
Fendora grants approved Vendors a revocable, non-exclusive right to list approved products, respond to availability requests and fulfil accepted orders. Fendora coordinates the marketplace, communications, payment flows when activated, customer support and delivery arrangements. The Vendor is an independent seller; Fendora does not employ the Vendor, guarantee sales or take ownership of the Vendor's inventory merely by listing it. No minimum sales volume or exclusivity is promised. The Vendor cannot legally bind Fendora or represent itself as a subsidiary.

3. ELIGIBILITY AND ONBOARDING
The Vendor shall provide accurate legal/trading name, contact details, pickup location, business registration and tax information where applicable, authorized representative, ownership/beneficial ownership data where reasonably needed, payout-account evidence, and any licences relevant to its product category. Fendora may reasonably verify documents and conduct risk screening; approval is discretionary but non-discriminatory. The Vendor shall notify material changes promptly and ensure all persons operating its account are authorized.

4. ACCURATE LISTINGS, STOCK AND PRICING
The Vendor controls its lawful advertised Product Price, stock availability, quality, specifications and fulfilment readiness. Each listing must be authentic, non-misleading, accurately photographed and categorised; any trademark or image must be owned or properly licensed. The Vendor must promptly confirm stock and selling price before Fendora accepts customer payment. No bait-and-switch, undisclosed substitutions, fake discounts or artificial splitting of listings/transactions to avoid commissions. Fendora may reject, pause or remove unlawful, unsafe, counterfeit or misleading offers, with a written reason and appeal route where practicable.

5. COMMISSION AND THE AGREED COMMERCIAL BASIS
Upon a Completed Sale, Fendora earns the Commission on each product unit using Schedule 1. Commission is not charged merely for uploading a product. The applicable percentage is determined by the final Product Price of the whole item; it is not a marginal or graduated calculation. The rate is 10% where Product Price is at least NGN 1,000 and up to and including NGN 100,000; it is 3% where Product Price exceeds NGN 100,000. Prices below NGN 1,000 require a further written policy decision and may not have a commission calculated under this schedule until the decision is approved. Calculations use naira and kobo with standard rounding to the nearest kobo. Multiple units are calculated per unit and summed; returns and legitimate reversals are recorded as corresponding credits, not hidden forfeitures.

6. SCOPE OF DEDUCTIONS AND TRANSPARENT STATEMENTS
Unless Fendora separately publishes and the Vendor accepts a different lawful schedule, Commission applies only to Product Price and not separately displayed delivery fees, packaging fees, mandatory taxes, or payment-provider charges. Payment-provider fees, refunds, chargebacks, vendor-funded discounts, penalties or authorised recovery amounts shall be individually itemised and deducted only if disclosed in advance, legitimately incurred, evidenced, and permitted by these Terms and applicable law. Any taxes applicable to Fendora's fee will be separately calculated as required by law after confirmation by Fendora's tax adviser. Fendora will make an itemised order ledger available showing original unit price, discount, Product Price, rate, commission, separate fees, refund adjustments and Vendor settlement.

7. PAYMENT COLLECTION AND SETTLEMENT
Where platform payments are enabled, Fendora or its licensed payment service provider may collect customer payments for the order as described at checkout. Funds held for refunds, chargebacks or fraud reviews shall be handled with appropriate segregation and records; Fendora must not inaccurately represent itself as a bank or escrow provider. Vendor settlement is due only for cleared, eligible Completed Sales less documented lawful deductions. The payout cycle, settlement reserve (if any), supported bank accounts and dispute window must be approved in Schedule 2 before live onboarding. Fendora will not unilaterally invent a payout deadline or charge. The Vendor may dispute an entry via officialfendora@gmail.com, and Fendora must investigate and provide its calculation/evidence.

8. VENDOR PREPARATION AND HANDOVER TO COURIER
The Vendor shall inspect goods and confirm correct variant, quantity, freshness and condition, take appropriate product and packaging photographs, seal and label the parcel, record weight and dimensions and make it available at the confirmed pickup window. The Vendor must not disclose confidential recipient information to unnecessary staff or third parties. The courier's external-package pickup confirmation transfers physical custody to the courier as specified in the applicable delivery agreement; the Vendor remains responsible for defects, misdescription, incorrect items and inadequate packaging attributable to it. Third-party courier responsibility is governed by the courier's own contract and applicable law.

9. CUSTOMER RIGHTS; RETURNS, REFUNDS AND CLAIMS
The Vendor must cooperate with Fendora in resolving non-delivery, defective, misdescribed, unsafe, counterfeit, wrong or missing goods and any other mandatory consumer-law remedy. A "no refund" statement cannot defeat statutory rights. Fendora may reasonably refund a customer under the accepted Returns & Refunds Policy or law, after prompt notice and review where feasible. If the fault is attributable to the Vendor, reasonable documented cost may be recovered from eligible settlement; where fault belongs to the courier or Fendora, the Vendor shall not automatically be charged. If fault is disputed, evidence and fair investigation are required, and undisputed balances should not be withheld unnecessarily.

10. DATA PROTECTION, CONFIDENTIALITY AND SOLICITATION
Each party shall process customer, Vendor and recipient personal data only for authorised marketplace purposes and in compliance with the Nigeria Data Protection Act 2023 and other applicable law. Vendors ordinarily receive product-preparation details, not the recipient's full address or phone. Vendors shall use adequate access controls, notify Fendora promptly of suspected breaches, limit access and retain or delete data as instructed and lawfully required. Vendor shall not use Fendora-supplied customer/recipient data for independent solicitation or to circumvent a Fendora-introduced transaction; however, this does not restrict lawful independently developed business relationships. Additional data-processing terms will be signed where required.

11. LICENCES, PRODUCT SAFETY AND INTELLECTUAL PROPERTY
The Vendor warrants it is authorized to sell each product and that goods comply with applicable laws, safety, labelling, advertising, sector licensing and intellectual property rules. The Vendor licenses Fendora to display approved product photos, descriptions, marks and pricing only for marketplace operation, promotion of the listed goods, customer service and records, for the term of their lawful use. No transfer of ownership is implied. Fendora may preserve evidence of infringing or unsafe listings for legitimate investigations.

12. COMPLAINTS, WARRANTIES AND ACCOUNTABILITY
The Vendor shall respond to a material order issue or verification request without unreasonable delay and maintain product inspection, supply and customer-support evidence. Fendora shall give notice of material allegations and an opportunity to respond where it does not endanger customers or evidence. Remedies may include correction, replacement, lawful refund, temporarily pausing a listing, withholding only reasonably disputed sums, or account suspension in serious cases. Neither party may conceal consumer complaints or retaliate against legitimate whistleblowers.

13. COMMISSION CHANGES, POLICY VERSIONS AND RE-ACCEPTANCE
Fendora may propose future changes to the rate schedule with at least 14 days' advance notice as an operational draft standard, subject to legal review. An increased or materially altered commission applies only to orders accepted after the effective date and after the Vendor affirmatively accepts the revised schedule; no retrospective fee is permitted on a completed transaction. Fendora must retain the accepted version, notice, effective date, acceptance audit record and customer-order association. If a Vendor declines a required material amendment, it may stop accepting new orders and close its account while settling outstanding lawful obligations.

14. ACCOUNT SUSPENSION, TERMINATION AND RECONCILIATION
Either party may terminate on 14 days' written notice, subject to any separately signed individual arrangement. Immediate restriction is allowed for fraud, dangerous products, serious illegal conduct, severe data incidents or other urgent risks, with reasons, review and an orderly settlement process where lawful. Termination does not erase pending customer refunds, outstanding legitimate commissions, accounting records, confidentiality obligations or surviving claims. Fendora shall provide a final itemised ledger and a mechanism to contest discrepancies.

15. LIABILITY, INDEMNITIES AND DISPUTE RESOLUTION
Each party is responsible for its own proven breach, negligence and unlawful conduct. The Vendor shall indemnify Fendora against reasonable direct third-party losses caused by unlawful goods, infringement, fraud, material misdescription, or defective packaging attributable to the Vendor, after fair notice and an opportunity to defend, except to the extent Fendora or a courier caused the loss. Fendora remains responsible for its own wrongdoing. No exclusion limits liability that cannot lawfully be excluded. The parties first attempt written good-faith resolution and then use competent courts or a mutually agreed dispute mechanism in Nigeria; neither party must forfeit statutory rights.

16. NOTICES, RECORDS AND ACCEPTANCE
Notice to Fendora: officialfendora@gmail.com; registered address: 15 Ohafia Road, Kubwa, FCT, Nigeria. Vendor notices use the verified email registered to the account. This Agreement, the versioned commission schedule, any approved addenda and signed transaction-specific modifications constitute the complete agreement as to the marketplace relationship. The Vendor accepts this Agreement by ticking an unticked checkbox next to links to this full version and Schedule 1. Fendora records the Vendor account, the person who accepted and their stated authority, the time, this version and its SHA-256 hash, the wording displayed, and the IP address and browser used. The Vendor can download a copy of this Agreement and an acceptance receipt from the vendor dashboard. Record retention and admissibility are governed by law.

SCHEDULE 1 - VENDOR COMMISSION SCHEDULE
Unit product selling price (NGN) | Commission rate | Calculation rule
NGN 1,000 to NGN 100,000 inclusive | 10% | 10% x the entire Product Price
Above NGN 100,000 | 3% | 3% x the entire Product Price
Below NGN 1,000 | To be approved | No commission is calculated until a rate is approved and published; the Vendor is told the rate before such a sale is settled.
Examples (unit Product Price: commission, Vendor proceeds before other lawful deductions):
NGN 1,000: NGN 100, NGN 900
NGN 50,000: NGN 5,000, NGN 45,000
NGN 100,000: NGN 10,000, NGN 90,000
NGN 100,001: NGN 3,000.03, NGN 97,000.97
NGN 250,000: NGN 7,500, NGN 242,500
This is a per-item, whole-price tier, not a progressive tax-style bracket. Commission is calculated per unit in naira and kobo and rounded to the nearest kobo (half a kobo rounds up). A Vendor's acceptance of these terms is evidence of agreement to the rates, not a waiver of legal rights.

SCHEDULE 2 - SETTLEMENT AND OPERATIONAL PARTICULARS
(a) Cleared sale and delivery verification: a sale is settled only after Fendora has verified the customer's payment and has independently verified delivery, by the recipient's delivery code, the recipient's signature, confirmation by the recipient or customer, or another documented check approved by an authorised Fendora officer. A courier's or rider's report alone is not verification.
(b) Payout cycle and release: each verified Completed Sale becomes payable after a release period of up to 48 hours, so that delivery problems can be reported. During the pilot every payout is approved by Fendora's founder or finance officer before it is sent.
(c) Payment method: bank transfer to a Nigerian bank account in the Vendor's own name or registered business name that Fendora has verified, through Fendora's bank or licensed payment provider. Changing the account pauses payouts until the new account is verified. Fendora never asks for a banking password, PIN, OTP or card details.
(d) Holds: a payout may be held while a refund, cancellation, return, chargeback, payment dispute, fraud check or payment mismatch on the order is open.
(e) Refunds and chargebacks: a sale cancelled or fully refunded before settlement earns no commission and no settlement. A refund attributable to the Vendor after settlement is shown on the Vendor's statement with the reason and may be set off against later payouts; Fendora never debits the Vendor's bank account.
(f) Promotions: discounts funded by the Vendor reduce the Product Price on which commission is charged. Discounts funded by Fendora do not reduce the Vendor's settlement.
(g) Payment-provider charges: card and payment processing fees are borne by Fendora unless Fendora gives notice of a change under clause 13.
(h) Taxes: any tax on Fendora's commission or withholding on Vendor settlements is applied only as required by law, as confirmed by Fendora's tax adviser, and shown separately on the Vendor's statement.
(i) Statements and disputes: the Vendor can view and download an itemised statement in the vendor dashboard and may dispute an entry within 30 days by contacting officialfendora@gmail.com with the order reference.
(j) Authorised signatory for vendor dispute settlements: Fendora's Chief Executive Officer or a person the Chief Executive Officer authorises in writing.`;
