# 09 — Troubleshooting and FAQ

Audited commit: `0cd7d51` (`codex/cloudflare-aws-pilot`, 17 Dec 2026).

**Rule for this file:** every resolution below is something the platform actually supports, traced to code. The quoted messages are the exact server messages (error code in brackets). Where the platform offers no self-service fix, the resolution says "contact Fendora support" or "an administrator must…" and names the real screen. Nothing here has been invented.

Note: some older server messages spell the company "Fendor" (without the *a*). That is a known copy inconsistency (see `12_FEATURE_AVAILABILITY_AND_GAPS.md`), not a different company.

---

## 1. Customers

### 1.1 Account and sign-in

| Symptom / message | Cause | Resolution supported by the platform |
|---|---|---|
| "Email or password is incorrect." `INVALID_CREDENTIALS` | Wrong email or password. | Use **Forgot password** (`/forgot-password`). A reset link is emailed; open it (`/reset-password`) and choose a password of 12–128 characters. |
| "This link is invalid or expired. Request a new one." `INVALID_TOKEN` | Verification or reset link used, expired or mistyped. | Request a new link: **Forgot password** again, or resend the verification email from the sign-in/verify screen (`auth/resend-verification`). |
| "Verify your email first." `EMAIL_UNVERIFIED` | Account created but the email link was not opened. | Open the verification email (`/verify-email`). If it did not arrive, resend it. Check spam. |
| "Use a password of 12–128 characters." | Password too short/long. | Choose a password of 12–128 characters. |
| "Please sign in again." / "Sign in to continue." | Session ended (sessions last 7 days) or signed out. | Sign in again at `/login`. |
| "Request origin is not allowed." `INVALID_ORIGIN` | The request did not come from the Fendora site itself (e.g. an old tab on another address). | Reload the page on `fendoraworld.com` and try again. |
| "Tick the box to agree to Fendora's Terms and Privacy Notice." `TERMS_REQUIRED` | Sign-up without accepting terms. | Tick the box on the sign-up form. |

**Not supported:** customers cannot change their sign-in email from the app, and there is no customer account suspension or deletion screen (see gaps). Direct them to support.

### 1.2 Requesting a gift

| Symptom / message | Cause | Resolution |
|---|---|---|
| "This vendor is not taking orders right now. Use "Ask the vendor" to find out when they reopen." `VENDOR_CLOSED` | Vendor switched their store to closed. | Use **Ask the vendor** on the product page, choose another vendor's product, or save it to the wishlist. |
| "Not enough unreserved stock for this request." `INSUFFICIENT_STOCK` | Other customers' holds use the remaining stock. | Lower the quantity or try later. |
| "This product is available now. Request it to order." `IN_STOCK` | Tried to set a back-in-stock alert on an item that is in stock. | Request it normally. Alerts are only offered when an item is out of stock. |
| "Your wishlist holds up to 200 products…" `WISHLIST_FULL` | Wishlist limit 200. | Remove a saved item first. |
| Product page allows at most 10 | UI limit "Maximum 10 per order". | Send a second request, or ask the vendor. (API accepts 1–1000; the UI caps at 10.) |
| Order shows **Checking availability** for a long time | Vendor has up to 60 minutes (`VENDOR_RESPONSE_MINUTES`) to respond. | Wait. The vendor gets a reminder 5 minutes before the deadline; at the deadline admins are alerted and the customer is told "Fendora is checking availability… you may review or cancel". The customer may **Cancel** at this stage. |
| Order shows **Unavailable** | Vendor declined. No money was taken. | Choose another product. Nothing to refund (payment is only possible after the vendor confirms). |

### 1.3 Checkout and payment

| Symptom / message | Cause | Resolution |
|---|---|---|
| "Save delivery details first." / "Select a supported delivery zone and save delivery details." `DELIVERY_REQUIRED` | No delivery address saved or zone has no price. | Fill **Delivery details** on the order (zone, recipient name, phone, address ≥10 characters). Launch area is Abuja only. |
| "Delivery coverage needs review." `UNSUPPORTED_ZONE` | Zone is inactive. | Choose an active delivery area; otherwise contact support. |
| "Confirm stock before calculating checkout." `INVALID_STATE` | Vendor has not confirmed availability yet. | Wait for the vendor's confirmation (state **Reserved**). |
| "Reconfirm availability before payment." `RESERVATION_EXPIRED` | The 60-minute stock hold (`RESERVATION_MINUTES`) ran out. The order returns to **Checking availability**. | Wait for the vendor to confirm again, then recalculate and accept the new quote. |
| "Review the current quote." / "Customer must accept the current quote." `QUOTE_CHANGED` | The quote changed (gift details, delivery or packaging edited, or admin re-quoted). | Press **Calculate my total** again and accept the new quote. |
| Promo: "Promo codes use 3 to 20 letters or numbers." / "This promo code is not valid for this order." / "has expired" / "is not active yet" / "has reached its limit" / "You have already used this promo code." / "This order is too small for this promo code." | `PROMO_*` checks. | Check the code, dates and minimum spend. Each code is once per customer. Vendor codes only apply to that vendor's products. A code reduces the product subtotal only, not delivery or packaging. |
| "Online payments are being connected… Do not pay a vendor directly." | No online provider is configured for this environment (e.g. previews). In production Paystack is configured. | Do not pay anyone directly. Wait or contact support. |
| "Secure checkout is still being prepared. Wait a moment before trying again." `PAYMENT_INITIALIZING` | A Paystack session is being created. | Wait a few seconds; the existing attempt is reused (no double charge). |
| "Paystack still reports this payment as pending. Do not pay again yet." `PAYMENT_PENDING` | Paystack has not confirmed the transfer/charge. | Do not pay again. Fendora reconciles with Paystack automatically (webhook + worker every 5 minutes). Contact support if it stays pending. |
| "The previous payment attempt still needs Fendora review." `PAYMENT_REVIEW` / "Fendora must resolve the current payment or order review before checkout." `FINANCIAL_REVIEW` | Payment mismatch, duplicate charge or ineligible payment placed the order on **financial hold**. Money is kept, not lost. | Contact support. An administrator resolves it under **Operations & audit → Payment exceptions**. |
| Paid but order still **Awaiting payment** | Callback/webhook not yet processed, or payment held for review. | Wait a few minutes and refresh (pages auto-refresh). If unchanged, contact support with the order number. Do not pay again. |

**Payment options that exist:** Paystack (NGN) in production. Flutterwave and PayPal code exists but is only offered when their keys are set and public checkout is on (not confirmed as configured; do not promise them). Manual bank transfer instructions only appear if `PAYMENT_BANK_*` variables are set (needs confirmation). No cash on delivery, wallet, instalments or crypto exist.

### 1.4 After payment

| Situation | Resolution |
|---|---|
| Want to cancel after paying | Open the order → **Request cancellation or return** (`/orders/[id]/remedy`). **Cancel before dispatch** is allowed while the order is Confirmed, Preparing or Ready for dispatch. Give a reason (10–1000 characters). Fendora reviews it. |
| Item already dispatched / delivered and wrong | Choose **Return or post-dispatch review**. Fendora reviews; a return must be physically confirmed before a refund. |
| "An existing remedy must be resolved." `REMEDY_EXISTS` | Only one open request per order. Wait for Fendora's decision. |
| "Confirmed/fulfilled orders require a separate remedy review." `PAID_REMEDY_REQUIRED` | A paid order cannot simply be cancelled; use the remedy request above. |
| When is my refund paid? | Fendora records refunds after the money is sent through Paystack or the bank. The app does not move the money itself. Timing depends on Paystack/bank. |
| "You can rate this order after it has been delivered." `NOT_DELIVERED` | Reviews open only once the order is **Delivered**. |
| "Fendora has taken this review down…" `REVIEW_REMOVED` | Moderated by Fendora. Contact support if you think it is a mistake. |
| "Text and WhatsApp updates are not available yet." `MESSAGES_UNAVAILABLE` | SMS/WhatsApp provider is off in production. | Use in-app notifications and email. |
| Choose a delivery date | Not supported. "Delivery timing is coordinated by Fendora; customer input is not a promised date." A preferred time can be noted (scheduled mode). |
| Change the delivery address after paying: "Contact Fendor to change this delivery." `DELIVERY_LOCKED` | Contact support. |

### 1.5 Messages with vendors

| Message | Resolution |
|---|---|
| Phone number blocked in chat | By design: phone numbers in any form (digits, words, other languages) are blocked to keep payment and delivery on Fendora. Use the chat itself. |
| "You are sending messages too quickly. Wait a few minutes and try again." / "You have started many conversations today…" `RATE_LIMITED` | Wait, or contact support. |
| "This store is not taking messages right now." `STORE_UNAVAILABLE` | Vendor not approved or suspended. Choose another store. |
| "This conversation has been closed by Fendora." `CONVERSATION_CLOSED` | Closed after a report. Contact support. |
| Abusive message | Use **Report** in the conversation. Admins can only read reported chats. |

---

## 2. Vendors

| Symptom / message | Cause | Resolution |
|---|---|---|
| "Submit your vendor application first." / "Approved vendor access required." `VENDOR_NOT_APPROVED` | Not applied or not approved yet. | Complete the 5-step application (`/vendor/onboarding`) and wait for Fendora's decision. |
| "Vendor onboarding currently supports Nigeria." `UNSUPPORTED_COUNTRY` | Only Nigeria-based vendors. | None in-app. |
| "Vendors must be at least 18 years old." `AGE_REQUIRED` | Date of birth under 18. | Not eligible. |
| "Complete your personal details first." `PROFILE_INCOMPLETE` | Step order enforced. | Finish the personal details step. |
| "Your existing application cannot be resubmitted in its current state." `APPLICATION_EXISTS` | Already submitted/approved. | Wait for review; if Fendora requested changes, edit and resubmit. |
| "Add a product image before publishing." / "Live products need an image." `IMAGE_REQUIRED` | No photo. | Upload at least one JPEG, PNG or WebP (≤5 MB, up to 8; first is the cover). |
| "Upload a valid JPEG, PNG or WebP image within the supported dimensions." `INVALID_IMAGE` | Wrong format/size. | Re-export the photo as JPEG/PNG/WebP under 5 MB. |
| "Image processing is temporarily unavailable…" `IMAGE_PROCESSING_UNAVAILABLE` | Temporary. | Try again shortly. |
| "Replace or remove the rejected product image before publishing." `IMAGE_REJECTED` | Admin rejected a photo. | Replace it. |
| "Fendora took this listing down. Edit it to address the note, then publish again." `TAKEN_DOWN` | Admin take-down. | Read the note, edit the product, publish again. |
| "Product has active reservations. Contact Fendor before editing." `ACTIVE_RESERVATIONS` | Customers hold stock. | Wait until holds end or contact support. |
| "Product changed. Ask the customer to create a new request." `PRODUCT_CHANGED` | You edited the product after the request was made. | Decline, or ask the customer (via chat) to request again. |
| Missed the 60-minute response deadline | Admins are alerted; the customer may cancel. | Respond as soon as possible from **Orders**; keep the store **closed** when you cannot respond. |
| Hold expired after you confirmed ("Reconfirm availability…") | Customer didn't pay within 60 minutes. | The order returns to **Checking availability**; confirm again if you still have stock. |
| "Invalid fulfilment transition." | Wrong order of steps. | Follow: Confirmed → **Start preparation** → **Mark ready for collection**. Dispatch and delivery are Fendora's steps. |
| "Payment or remedy review must be resolved." `ORDER_BLOCKED` | Order on financial hold or under a cancellation/return review. | Do not prepare; wait for Fendora. |
| Chat number blocked; "10+ digit numbers" flagged | Platform rule. | Send prices and quantities only; never phone numbers or account numbers. |
| "Promo codes use 3 to 20 letters or numbers." / "Choose between 1 and 100 products." / "Flash sales can run for at most 31 days." / "This product belongs to another store." | Promotion validation. | Fix the field as described. |
| "Your store settings changed. Reload before saving." `STALE_VERSION` | Edited in two tabs. | Reload and redo the change. |
| "Enter your 10-digit NUBAN account number." / "Choose your bank from the list." | Bank form validation. | Correct the details. |
| "Another vendor uses this bank account. It cannot be verified." `ACCOUNT_IN_USE` | Duplicate account. | Use your own business account. |
| "You have changed your bank account too many times today…" `TOO_MANY_ACCOUNTS` | Daily limit. | Try tomorrow or contact support. |
| Bank name doesn't match | Founder decision (15 Dec): a name mismatch is a **warning only**, Fendora may ask for ID. | Upload the requested ID if asked. |
| "Vendor earnings are not switched on yet." / "Vendor payouts are switched off. The founder must enable them." / "No vendor agreement has been published yet." | Payouts are **flagged off** in production. | Nothing to do yet; earnings are recorded when the ledger is on. Do not promise payout dates in training. |
| "Delivery booking is not available right now. Contact Fendora support." `LOGISTICS_UNAVAILABLE` | Logistics booking not active. | Fendora coordinates delivery manually. |

---

## 3. Administrators (restricted material)

| Message | Meaning | Supported resolution |
|---|---|---|
| "Administrator access required." `FORBIDDEN` | Not an admin account. | Use an admin login. Admin role is granted from the server script (`scripts/grant-admin.ts`), not from the UI. |
| `SELF_REVIEW` "Another administrator must review this order." / "Another operator must allocate this refund." / "…verify this delivery." / "You cannot review your own application/product." | Two-person rule: an admin who is the customer or vendor on the record cannot act on it. | Ask the second admin login to act. |
| `FOUR_EYES` "The operator who marked the order delivered cannot also verify it." / "Another person must approve a payout you created." / "Another operator must release a fraud or chargeback hold." | Four-eyes rule. | A different admin completes the step. |
| "Verify actual receipt in Fendor's bank account." `BANK_CHECK_REQUIRED` | Checkbox not ticked. | Check the bank statement first, then tick **bank receipt checked**. |
| "Received funds exceed the supported quote range." `PAYMENT_MISMATCH` | Amount ≠ accepted total. | Investigate in **Operations & audit → Payment exceptions**; correct the receipt or record a refund of the excess. |
| "Only an unverified manual bank receipt can be rejected." `PAYMENT_NOT_REJECTABLE` | Receipt already verified or refunded. | Use refund/correction instead. |
| "Refund exceeds remaining received funds." `REFUND_EXCEEDS_RECEIPT` | Over-refund. | Record the correct amount. |
| "Only excess funds can be refunded here after confirmation. Principal needs a fulfilment-aware remedy review." `PAID_REMEDY_REQUIRED` | Paid order. | Approve a remedy first (cancellation/return), then record the refund. |
| "Record completed refunds of all remaining funds first." `FUNDS_REMAIN` | Closing before refunds total zero. | Record each Paystack/bank refund, then close. |
| "Confirm physical return with evidence first." `RETURN_REQUIRED` | Return remedy. | Mark the order **returned** with an approved proof upload, then close the remedy. |
| "A vendor payout for this order is in progress…" `PAYOUT_IN_PROGRESS` / "The vendor has already been paid…" `VENDOR_ALREADY_PAID` | Payout ledger guard. | Wait/cancel the payout, or tick the acknowledgement. |
| Dispatch rejected: "Assign a Fendor operator." `INVALID_ASSIGNEE` | Dispatch needs an assigned admin and a tracking reference (3–100 characters). | Fill both. |
| Delivered rejected | Needs an approved proof upload (purpose "proof") and **proof checked**. | Approve the upload in **Operations & audit → Pending secure uploads** first. |
| Shipment: "Logistics provider not found" / `PROVIDER_INACTIVE` | The chosen provider is inactive (in production, JAM-Forte is active and Fendora delivery is inactive, as of 18 Dec). | Choose an active provider; activating another one is a founder decision. |
| "Vendor payouts are switched off…" `PAYOUTS_DISABLED`, `NO_PAYOUT_APPROVERS`, `PROVIDER_ARRANGEMENT_UNCONFIRMED` | Flags/env not set. | Founder decision; not an operator fix. |
| "Test payment simulation is disabled." `REVIEW_MODE_REQUIRED` | Simulation only in `BETA_REVIEW_MODE`. | Never simulate in production. |
| `STALE_VERSION` "Reload …" | Someone else changed the record. | Reload, re-check, repeat. |

---

## 4. Frequently asked questions

**Customers**
1. *Why can't I pay straight away?* Fendora first asks the vendor to confirm stock (up to 60 minutes). You only pay after confirmation, so you never pay for something unavailable.
2. *How long is the item held for me?* 60 minutes after the vendor confirms. If you don't pay in time the hold ends and the vendor must confirm again.
3. *Where do you deliver?* Abuja only at launch (Wuse and other configured delivery areas, each with its own price).
4. *Can I choose the delivery date?* No. You can add a preferred time; Fendora coordinates the actual time.
5. *How do I pay?* Paystack (Naira). Never pay a vendor directly.
6. *Can I send a surprise?* Yes: choose **surprise** delivery; the rider calls the sender, not the recipient.
7. *Can I cancel?* Before paying: yes, from the order. After paying: send a cancellation/return request for Fendora to review.
8. *How do refunds work?* Fendora approves the request, sends the money through Paystack or the bank, and records it on your order.
9. *Can I talk to the vendor?* Yes, with **Ask the vendor**. Phone numbers are blocked in chat.
10. *Can I get SMS/WhatsApp updates?* Not yet. Use notifications and email.

**Vendors**
1. *Does Fendora approve each product?* No. Approved vendors publish directly; Fendora can pause or take listings down.
2. *Who delivers?* Fendora coordinates collection and delivery. You mark the order ready for collection.
3. *What is the commission?* Policy v1.0 (effective 17 Dec 2026): 10% of the product price up to ₦100,000 (including under ₦1,000), 3% above. Delivery and packaging carry no fee.
4. *When do I get paid?* The approved policy is 24 hours after Fendora verifies delivery, but paying vendors is not switched on yet. Don't quote dates until Fendora announces the start.
5. *Can I close my store temporarily?* Yes: **Settings → Taking orders → Close my store for now**.

**Administrators** — see section 3 and `04_ADMIN_USER_GUIDE.md`.
