# Fendor product and operating decisions

## Automatic destination pricing — 5 November 2026

- Standard orders use centrally maintained packaging prices and an average fixed delivery fee for each supported destination, initially Abuja. Vendor pickup locations can differ; the destination fee is the business's average, not a live route calculation.
- Vendors still confirm and reserve stock. Customers choose packaging, save recipient/address details, calculate the total and accept it before paying. Admin quoting is an exception, not the standard path.
- Relationship and occasion remain in gift details. Customer totals are calculated on the server and stored as immutable quotes; later rate edits do not alter accepted totals.
- Rates remain unconfigured by default. Local sample rates are explicitly labelled test data; they are not approved public prices or nationwide coverage.
- Local in-app notifications and expiry run using `node --env-file=.env.local scripts/local-operations.ts` from apps/web. This local worker intentionally does not send external email.

## Review programme retired — 3 November 2026

- The founder requested ending the temporary team-review flow both locally and on Netlify, restoring the standard customer and vendor journeys.
- Application runtime no longer enables the access-code gate, automatic account verification, or simulated checkout through BETA_REVIEW_MODE. Old review entry links return to the homepage.
- Homepage and shop remain public. New accounts use email verification; customer sign-in opens the homepage unless continuing an explicit task, while vendor and admin destinations follow server identity.
- Paystack test credentials remain test credentials. Ending team review does not authorise real charges or remove stock, quote, vendor approval, or payment-verification checks.
- Historical review accounts and order records are retained. Designer-screen fidelity and outstanding onboarding work require a separate comparison against the approved Figma flow.
- Netlify must receive the updated application before this retirement takes effect there.

Updated: 11 October 2026

## Agreed direction

- Keep a distinct Fendor homepage with a clear route to the store. This supersedes the earlier recommendation to use the store as Home.
- The UX handoff must cover the complete customer, vendor and Fendor operations journeys, including registration, login, recovery, account management and exceptions, rather than only ordering.

- Fendor manages customer communication and coordinates local vendors and fulfilment partners. The initial model does not use open customer-to-vendor chat.
- Customers may complete personalisation questions while product availability is pending. Save their progress and clearly distinguish a pending request from a confirmed order.
- Customers should be able to leave the page and receive an update rather than remain waiting for vendor approval.
- Put a deadline on vendor confirmation, with reminders, support escalation and alternatives. Exact timings remain undecided and must account for operating hours and delivery cutoffs.
- Vendor approval should reserve the exact product or variant and quantity for an explicit period. Recheck expired reservations before confirming fulfilment.
- Verify payment before beginning fulfilment. The previously selected initial approach is admin verification of offline payment.
- Do not substitute an unavailable product without customer approval. Fendor handles communication and offers appropriate alternatives or cancellation/refund if a confirmed order cannot be supplied. Supplier cost responsibility needs agreement.

## Constraints and priorities raised by the founder

- Fendor relies on local vendors across Nigerian states rather than a Fendor warehouse.
- Waiting for a vendor to inspect their phone and approve every purchase risks frustrating customers.
- Fast vendor responsiveness must be part of vendor eligibility. A literal always-online requirement is a founder suggestion, not a final operating rule.
- Record accepted solutions as discussions continue. Do not treat recommendations as agreed decisions.

## Proposal for discussion: advance stock allocation and service slots

- Vendors allocate a small, physical quantity of selected products to Fendor at their own premises for an agreed selling window.
- Fendor can accept orders against this allocation without manual per-order availability approval, subject to preparation capacity, supported options, delivery coverage and valid reservations.
- Restrict the faster path to standard packages with agreed prices, preparation commitments and delivery arrangements. Custom work retains confirmation requirements.
- Vendors open and close selling windows and maintain a primary and backup contact. Pause new orders when allocation freshness or operational coverage is uncertain.
- During the pilot, a human vendor check-in activates a selling window; phone notifications alone are not evidence of reliable stock or readiness.
- Founder decision 2026-12-15: dated selling windows are replaced by a simple open/closed switch in vendor Settings. Every vendor is open by default; a closed vendor keeps their store and products visible (marked "Not taking orders right now") and can still be messaged, but cannot receive new order requests. Migration 029.
- Pilot in one limited service area before expansion. Quantities, acknowledgement times, sales windows and delivery targets are not yet agreed.
- Offline payment verification remains a separate speed bottleneck and must not be presented as automatic confirmation.

## Temporary private-review decision — 25 October 2026

- The pre-November team review uses an explicit environment-gated test mode. It may auto-verify new reviewer accounts because the Resend sandbox cannot deliver verification mail to the full team without a verified Fendor domain.
- Test checkout never shows bank details or asks for a transfer. After quote acceptance, a Fendor administrator may create an auditable simulated payment so fulfilment screens can be reviewed end to end.
- Before the November beta, disable test mode, verify a Fendor email domain, approve the legal business bank account or payment provider, and rerun customer, vendor, admin, refund and payment checks using the real release configuration.
- The five-person team review may use a shared access-code gate in front of the otherwise public Netlify URL. The code is stored only in hosting configuration, grants a seven-day HTTP-only browser session and must be removed or rotated before wider access.
- The private-review gate opens the customer/vendor choice first. Review-mode signup creates the verified session immediately: customers continue to the homepage and vendor applicants continue through vendor onboarding.
- A distinct multi-step customer preferences/onboarding journey is still outstanding. The current customer path covers role choice, account creation and automatic review sign-in only; do not report the additional customer journey as complete until its approved fields and screens are implemented.

## Local customer account experience — 26 October 2026

- Customer signup and ordinary sign-in open the homepage. The header uses My Account for the private order/tracking/support space.
- Explicit sign-in destinations, including My Account, order details and checkout, remain intact.
- Approved vendors, vendor applicants and administrators retain their role-specific destinations.
- Build and review these changes locally. Do not push, merge or deploy them until the founder explicitly requests publishing.

## Local vendor catalogue experience — 26 October 2026

- Approved vendors can create drafts, securely upload product images, edit listing details, price and stock, submit listings for moderation, and pause live listings. (Superseded 1 December 2026: vendors publish directly; see below.)
- Any vendor edit returns the listing to draft and requires a fresh Fendor review before it becomes public again.
- Listings with reserved customer stock cannot be edited until Fendor resolves the active requests.
- Customer availability requests expose only the product, quantity and fulfilment state to the vendor. Fendor retains customer identity, personalisation, payment and delivery details.
- These vendor improvements remain local until the founder explicitly requests publishing.

## Hosted online checkout — 26 October 2026

- Live checkout begins only after the vendor confirms availability, Fendor prepares the full product, packaging and delivery quote, and the customer accepts that exact quote.
- Customers may use Paystack, Flutterwave or PayPal when Fendor has configured the provider. Provider secret keys remain on the server and checkout opens on the provider's hosted payment page.
- A browser redirect never confirms an order. Fendor rechecks the reference, exact provider amount, currency and final status through the provider API; signed webhooks provide a second confirmation path.
- PayPal uses an approved settlement currency and a locked NGN-per-unit conversion rate because the Fendor quote is in NGN. The displayed provider total is stored with the payment attempt and must match exactly on verification.
- If money succeeds after stock, reservation or quote details change, Fendor records the payment, freezes the order for financial review and does not promise fulfilment until an administrator resolves it.
- Offline bank-transfer code remains available for historical records and later policy decisions, but the customer checkout presents hosted online payment when providers are configured.
- This checkout implementation remains local. Test credentials and provider sandbox accounts are required before staging validation; merchant approval and live credentials are required before collecting real money.

## Public vendor storefronts — 1 December 2026

- The founder asked for a public storefront for every registered vendor. Only approved vendors (application approved and vendor role held) get a live page; suspended, pending or changes-requested vendors return "not found".
- Public details: business name, store link, approval month and approved products. Phone numbers, pickup address, business location, registration number, documents, email and stock quantities stay private. Pending founder confirmation of exactly which details are public (decision card, 1 Dec 2026).
- Products across the site now show the vendor's business name and link to its store instead of "Approved Fendora vendor".
- Customers still order through Fendora: no direct customer-to-vendor contact, stock confirmation before payment unchanged.

## Light and dark theme — 1 December 2026

- The founder asked for light and dark themes before the storefront deploy. The site follows the device's setting by default; a round switch in the bottom-right corner overrides it and is remembered on that browser.
- Light mode is the existing design, unchanged. Dark mode is generated from it (`apps/web/scripts/theme-palette.py` → `src/styles/palette.css`): every CSS colour is a `--c-<hex>` variable with a dark value that inverts lightness and keeps hue. Tune a single dark colour by editing its line in the dark block. The homepage hero keeps its photo styling in both themes.
- New CSS should use `var(--c-<hex>)` colours (or the tokens) and re-run the script so dark mode covers them.

## Vendors publish their own products — 1 December 2026

- The founder asked for vendors to add products without admin interfering. Approved vendors now publish, edit and pause their own listings; there is no per-product admin approval.
- Fendora's role moves to monitoring: payment, checkout and delivery stay Fendora-controlled, and admins see every publish, order step, payment and delivery stage on the new Live activity page (`/admin/activity`). Each publish also sends admins an in-app notification.
- Admins can still take any listing down with a note to the vendor. A taken-down listing must be edited before it can be published again. Suspending a vendor still hides all their products.
- Vendor approval itself (business review before a vendor can sell) is unchanged.
- Product images no longer wait for admin review; they are still decoded and re-encoded on upload and only become public on a live listing.

## Vendors customise their stores — 1 December 2026

- The founder asked for more professional, vendor-branded store pages. Vendors now set a logo, banner, headline (60 characters) and tagline (120) under My store. Stores use Fendora's colour palette by default; a vendor may pick any custom store colour (founder, 2026-12-01), with button text set to black or white for readability (`/vendor/store`). Changes are live on save and recorded in the operations audit.
- Badges come from real data only: "New" for 14 days after a listing is created, "Bestseller" for a store's top products with at least 3 verified-paid orders. No ratings are shown until Fendora collects real reviews.
- Vendors may enter an optional original price; it is shown crossed out only when higher than the current price, and is never used for quotes or payment.
- No vendor WhatsApp, Instagram or TikTok links: customers still order and get support through Fendora. Trust claims on store pages stay limited to what Fendora actually does.


## Wishlists and back-in-stock alerts — 2 December 2026

- The founder asked for wishlists and "notify me when back in stock" alerts. Signed-in customers' wishlists are saved to their account and follow them across devices; signed-out visitors keep the browser-only list, which moves to the account when they sign in.
- Product pages now say "Sold out right now" when no unreserved stock is left. Exact quantities stay private, and customers can still request a sold-out product for the vendor to confirm.
- Alerts go out by email and as a Fendora notification once, when the listing is live and has stock again. The vendor still confirms stock before payment; an alert is not a reservation.

## Ratings and reviews — 2 December 2026

- The founder asked for ratings and reviews on products and stores so new customers can trust vendors.
- Only the customer of a delivered, payment-verified order can review it, once per order (1 to 5 stars, optional text up to 1,000 characters). They can edit it later. Reviews are labelled "Verified purchase".
- Public reviews show the first name and last initial ("Adaeze O."), the stars, the text and the date. Never an email, phone, address, order id or user id.
- Stores show the average across all their products' reviews. Hidden products and suspended stores hide their reviews.
- Vendors can read reviews of their products (`/api/vendor/reviews`) but cannot remove or reply to them. Vendors get an in-app notification for each new review.
- Fendora admins take reviews down at `/admin/reviews` with a note; a taken-down review is hidden, never deleted, can be restored, and every action is in the operations audit. A customer cannot edit a review Fendora took down.

## Buyer and vendor chat — 2 December 2026

- The founder asked for buyer and vendor chat that keeps phone numbers private. This replaces the earlier "no open customer-to-vendor chat" rule with chat that stays inside Fendora.
- Signed-in, verified customers start a conversation from a store page ("Message store") or a product page ("Ask … a question"). Vendors can reply but cannot start conversations. One conversation per customer and store; the latest product asked about is shown.
- Privacy: vendors see the customer's first name only; customers see the store's business name. Emails, phone numbers, addresses and user ids are never shown. Phone numbers, emails, links (including WhatsApp, Instagram, TikTok) and @handles are masked before a message is saved, so ordering and payment stay in Fendora checkout. Email alerts say a message arrived but never include its text, and are sent at most once an hour per conversation.
- Either side can report a conversation. Fendora operators can read a conversation only after it is reported (`/admin/messages`); each read is recorded in the operations audit. Operators can dismiss the report, close the conversation (with a note; neither side can then send) or reopen it.
- Limits: 30 messages per person per 10 minutes, 20 new conversations per customer per day. Suspended stores stop receiving messages.
- Orders, stock confirmation, quotes and payment are unchanged: chat is for questions, and the order still goes through Fendora.

## Ask the vendor and quick replies — 14 December 2026

- The founder found the product-page way to ask a question too hidden. Every product page now has an "Ask the vendor" button (under the title on desktop; on phones only below "Request to order", after the gift details) that opens a new message to that store about that product (sign-in first if needed). A vendor still cannot message their own store.
- Chats show ready-made quick replies (like ride-hailing apps) for customers and vendors. Customers can still type anything; their contact details are masked as before.
- (Superseded later that day, see below.) Vendors could also type, but letters only: any number (digits in any script, Roman numeral characters) or a run of four number words is refused, so phone numbers cannot be passed on. Prices, quantities and delivery fees are already shown on Fendora, so vendor quick replies point there.
- Later the same day the founder extended this: neither customers nor vendors may exchange phone numbers at all, including spelled out ("zero seven zero…"), mixed or in Nigerian languages. Such messages are refused instead of masked. Customers can still use prices, dates, times and quantities. Three attempts in a day alert Fendora admins and flag the conversation for review at `/admin/messages`.
- Later still (14 December 2026) the founder asked for vendors to send prices and quantities too, to help vendors sell. Vendors now follow the customer rule: ₦1,000, 3,000 naira, 25k, 30 pieces, 100 pcs, 2 left are fine; phone numbers in digits, words, mixes or Nigerian-language number words are still refused. Any run of 10 or more digits (an 11-digit number, or 10 digits after +234), even split by spaces or dashes or written next to ₦ or "pieces", is always treated as a phone number and alerts Fendora admins on the first attempt. Amounts and quantities that start with 0 are read as phone digits.

## Vendor feedback fixes (founder, 2026-12-05)

- SKUs are generated by Fendora (`FND-` + 8 characters, unique across the marketplace) when a product is created, and never change. Vendors no longer type SKUs; any `sku` sent to the create/edit APIs is ignored. Existing products keep their current SKUs (no backfill, no migration).
- Store share tools (Share button, link, QR code) are for the store's own vendor only: in the vendor hub and on their own public store page when signed in. Customers see "Message store" instead. `GET /api/stores/<slug>` returns `viewerOwnsStore` (true/false) for the signed-in viewer; it never exposes the vendor's id.

## Second courier: GoCaby (founder brief, 22 December 2026)

- GoCaby is an independent courier beside JAM-Forte. Fendora recommends one per parcel; an admin may override it with a reason before dispatch. One parcel never has two open bookings.
- Live GoCaby bookings stay off until production credentials and a controlled test are complete. Combined multi-vendor trips are compared but not booked until GoCaby confirms it supports booking them.
- Unsigned webhooks are only a prompt to check with the courier. A courier's "delivered" never completes an order or releases a vendor payout.
- Defaults chosen by Claude, which the founder may change: ranking weights 50% cost, 20% time, 20% record, 10% billing; GoCaby placeholder limits of 10 kg and ₦20,000 declared value.

## Verified tick and vendor plans (founder, 9 and 17 Dec 2026)

- Every approved vendor in good standing shows Fendora's verified tick beside their name (store, stores list, product cards and page, cart, chat, vendor hub). Suspension removes it with the store. The tick is never sold and never depends on a plan.
- Optional vendor Premium plans are prepared but off: Standard (free), Plus (₦5,000/month, ₦50,000/year) and Pro (₦15,000/month, ₦150,000/year) as starting prices that admins can change. Vendors pay ahead for 1, 3 or 12 months through Paystack; nothing renews automatically. Admins can grant plans for free with a recorded reason.
- Plans add tools and labelled visibility only. They never skip stock confirmation, change customer payment verification, or touch vendor payouts. Paid placement shown to customers must be labelled.
- Switches: `VENDOR_PLANS_ENABLED` (admin setup, needs migration 034) and `VENDOR_PLAN_CHECKOUT_ENABLED` (vendors can pay; founder approval).

