# 06 — End-to-end workflows

20 cross-role workflows. Each step lists the actor, action, screen, backend call, database change, notifications and the next step. Diagrams are also saved as separate files in [diagrams/](diagrams/). Machine-readable copy: [workflow-inventory.json](workflow-inventory.json).

> Notifications are produced by the scheduled worker (every 5 minutes in production), so in-app and email updates can lag an action by up to about 5 minutes.

## W01 · Customer registration and email verification

- **Initiator:** Customer
- **Initial screen:** /signup
- **Required information:** Full name, email, password (12–128 chars, typed twice), account type Customer, Terms/Privacy tick
- **Status:** IMPLEMENTED (email delivery not exercised in audit)
- **Where admins are involved:** None

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Customer | Fill the form and tap Create account | /signup | `POST /api/auth/signup` | users row (unverified), user_roles customer, policy_acceptances (terms, privacy), identity_tokens verify | Verification email queued in email_outbox | Open email link |
| 2 | Customer | Open the verification link | /verify-email | `POST /api/auth/verify-email` | users.email_verified_at set; token consumed | none | Sign in |
| 3 | Customer | Sign in | /login | `POST /api/auth/login` | sessions row | none | Account hub /account |

- **Success:** Verified customer signed in
- **Failure conditions:** Unverified accounts get "Verify your email first." on protected actions; expired link: "This link is invalid or expired. Request a new one."
- **Exceptions:** Resend link on /verify-email; signup answer is the same whether or not the email exists (privacy).

```mermaid
sequenceDiagram
  actor C as Customer
  participant F as Fendora web
  participant W as Worker (5 min)
  C->>F: /signup Create account (name, email, password, Terms)
  F-->>C: 202 "If eligible, Fendora has queued an email"
  W-->>C: Verification email
  C->>F: /verify-email (token)
  F-->>C: Email verified
  C->>F: /login
  F-->>C: Session cookie, /account
```

## W02 · Vendor onboarding and approval

- **Initiator:** Vendor applicant
- **Initial screen:** /signup (Vendor) or /welcome → /vendor/onboarding
- **Required information:** Country (Nigeria), date of birth (18+), Nigerian phone, business name, business location, registration number, business type (individual/company), Terms + Vendor Agreement tick
- **Status:** VERIFIED_LOCAL
- **Where admins are involved:** Admin approves, requests changes, rejects, suspends, reinstates

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Applicant | Create a vendor-intent account and verify email | /signup | `POST /api/auth/signup` | users.onboarding_intent=vendor | Verification email | /vendor/onboarding |
| 2 | Applicant | Complete 5-step wizard and submit | /vendor/onboarding | `POST /api/auth/profile; POST /api/vendor/application` | vendor_applications status submitted; policy_acceptances vendor_terms | Admins see the application in queue | Application submitted screen |
| 3 | Admin | Open Vendor applications, write a review note, choose Approve / Request changes / Reject | /admin/vendors | `POST /api/admin/vendor-applications/:id/review` | status approved → user_roles vendor granted (or changes_requested / rejected) | Email/in-app to applicant | Vendor workspace /vendor |
| 4 | Vendor | Complete readiness settings, store customiser, first product | /vendor/settings, /vendor/store, /vendor/products/new | `POST /api/vendor/profile, /api/vendor/store, /api/vendor/products` | vendor_profiles, store_profiles, products | Document upload goes to admin review | Live store /store/[slug] |

- **Success:** Approved vendor with a live store
- **Failure conditions:** Self-review is blocked; non-Nigerian country refused; under-18 refused ("Vendors must be at least 18 years old.")
- **Exceptions:** Changes requested lets the vendor resubmit; suspended vendors can be reinstated (vendor is emailed).

```mermaid
flowchart LR
  A[Vendor-intent signup + verify email] --> B[/vendor/onboarding 5 steps/]
  B -->|submit| C{Admin review /admin/vendors}
  C -->|Approve| D[Vendor role granted → /vendor]
  C -->|Request changes| B
  C -->|Reject| E[Rejected]
  D -->|Suspend access| F[Suspended]
  F -->|Reinstate access| D
  D --> G[Settings, store, first product]
```

## W03 · Vendor publishes a product (and admin take-down)

- **Initiator:** Vendor
- **Initial screen:** /vendor/products/new
- **Required information:** Title, category, description, at least one photo, price, stock; optional original price and extra photos
- **Status:** VERIFIED_LOCAL
- **Where admins are involved:** Monitoring and take-down only

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Vendor | Add photos (re-encoded to WebP, metadata stripped) | /vendor/products/new | `POST /api/uploads?purpose=product` | uploads row status approved | none | Fill details |
| 2 | Vendor | Tap Publish now (or Save as draft) | /vendor/products/new | `POST /api/vendor/products; POST …/:id/submit` | products status approved (live), SKU generated | Admins notified "Vendor published a product" (in-app) | Listing visible on /shop and store |
| 3 | Admin (optional) | Pause or Take down with a note | /admin/products | `POST /api/admin/products/:id/review` | status paused / rejected | Vendor sees note on Products page | Vendor must edit before republishing |

- **Success:** Product live in the catalogue
- **Failure conditions:** Validation errors (e.g. "Choose a supported category.", "Owned product image required.")
- **Exceptions:** Editing a product changes its version: open requests for it need a new request (PRODUCT_CHANGED).

```mermaid
flowchart LR
  A[Add photos] --> B[Fill listing] --> C{Publish now?}
  C -->|Save as draft| D[draft]
  C -->|Publish now| E[approved = live]
  D -->|Publish| E
  E -->|Vendor Pause| P[paused] -->|Publish| E
  E -->|Admin Pause| P
  E -->|Admin Take down + note| R[rejected = taken down]
  R -->|Vendor edits, then publishes| E
```

## W04 · Core gifting order (happy path, online payment)

- **Initiator:** Customer
- **Initial screen:** /product/[slug]
- **Required information:** Product and quantity; then recipient name, phone, address, delivery area; optional occasion, relationship, gift message, landmark, delivery mode; packaging; optional promo code
- **Status:** LIVE_REPORTED (online payment); rest VERIFIED_LOCAL with manual bank verification
- **Where admins are involved:** Quote (optional manual), payment exceptions, dispatch, delivery evidence, delivery verification

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Customer | Add to cart (optionally "Prepare as a gift" with message) | /product/[slug] → /cart | `none (browser storage)` | none | none | Continue to order request |
| 2 | Customer | Send availability request(s) | /orders/new | `POST /api/orders` | order_requests state checking_availability, availability_deadline = now + 60 min; order_events request_created | Customer "Your availability request has been received."; vendor "Confirm and reserve the requested stock, or decline if unavailable." (in-app + email, worker every 5 min) | Order detail |
| 3 | Vendor | Confirm availability | /vendor/orders | `POST /api/vendor/orders/:id/reserve` | state reserved; stock reserved_quantity += qty; reservation_expires_at = now + 60 min | Customer "Your product is available. Continue to checkout…" | — |
| 4 | Customer | Save gift and recipient details | /orders/[id]/delivery | `POST /api/orders/:id/personalise, /delivery` | gift_details; order_deliveries (encrypted) | none | Checkout |
| 5 | Customer | Choose packaging (+promo) and Calculate my total, then Accept this quote | /orders/[id]/checkout | `POST /api/orders/:id/auto-quote, /accept-quote` | order_quotes row; quote_acceptances; state awaiting_payment | Customer "Your complete total is ready to review." | Secure online checkout |
| 6 | Customer | Pay with Paystack | /orders/[id]/checkout → checkout.paystack.com | `POST /api/orders/:id/pay; callback + signed webhook` | payment_attempts pending → succeeded; payment_records verified; stock deducted; state confirmed; payment_verified=true; vendor earning recorded (if ledger on) | Customer "Payment verified. Your order is confirmed…"; vendor "Payment is verified. Open Orders and start preparation."; admins "Payment verified; monitor preparation…" | Order confirmed |
| 7 | Vendor | Start preparation, then Mark ready for collection (note required) | /vendor/orders | `POST /api/vendor/orders/:id/prepare, /ready` | state preparing → ready_for_dispatch | Customer and admins notified at each step | Awaiting Fendora collection |
| 8 | Admin | Record dispatch: assign operator, tracking reference, note | /admin/orders drawer | `POST /api/admin/orders/:id/dispatch` | state out_for_delivery; order_deliveries.assigned_to, tracking_reference, attempts+1 | Customer "Your order is out for delivery." | — |
| 9 | Admin | Upload proof, tick evidence checked, mark Delivered | /admin/orders drawer | `POST /api/uploads?purpose=proof; POST /api/admin/orders/:id/delivered` | state delivered; proof_id; earning updated | Customer "Your order has been marked delivered…"; vendor "Fendora has recorded delivery." | Customer can review |
| 10 | Customer | Rate and review | /orders/[id] | `POST /api/reviews/orders/:id` | product_reviews published | none | Review on product/store pages |
| 11 | Second admin | Verify delivery for vendor payout (ledger on) | /admin/payouts | `POST /api/admin/payouts/orders/:id/verify-delivery` | earning delivery_verified → payout_eligible after release window (default 48 h) and no holds | — | Payout (W17) |

- **Success:** Delivered gift, review recorded, vendor earning ready for payout
- **Failure conditions:** Any check failing at payment time puts the order on financial hold instead of confirming (see W12)
- **Exceptions:** Reservation expiry (W08), vendor decline (W06), no vendor response (W07), failed delivery (W11)

```mermaid
sequenceDiagram
  actor C as Customer
  participant F as Fendora
  actor V as Vendor
  actor A as Admin
  participant P as Paystack
  C->>F: Send availability request (product, qty)
  F-->>V: Notification: confirm or decline (deadline 60 min)
  V->>F: Confirm availability (stock reserved 60 min)
  F-->>C: "Your product is available"
  C->>F: Gift + recipient + delivery area
  C->>F: Packaging (+promo) → Calculate total → Accept quote
  C->>P: Pay (redirect)
  P-->>F: Callback + signed webhook
  F->>P: Verify reference, amount, NGN
  F-->>C: Order confirmed
  F-->>V: Payment verified: start preparation
  V->>F: Start preparation → Mark ready
  A->>F: Dispatch (operator + tracking)
  A->>F: Delivered (proof image)
  F-->>C: Delivered → rate and review
  A->>F: Second admin verifies delivery (payout ledger, flagged)
```

## W05 · Manual bank-transfer payment verification

- **Initiator:** Admin
- **Initial screen:** /admin/orders drawer
- **Required information:** Bank reference (3–160), amount received, review note (5–1000); a second admin verifies
- **Status:** VERIFIED_LOCAL
- **Where admins are involved:** Entirely admin-run

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Customer | Accepts quote (state awaiting_payment) and transfers to Fendora’s bank account if instructions are shown | /orders/[id]/checkout | `—` | — | — | — |
| 2 | Admin A | Record observed bank receipt | /admin/orders drawer | `POST /api/admin/orders/:id/record-payment` | payment_records under_review | none | Verify |
| 3 | Admin B (not the order’s customer or vendor) | Verify against bank (bank receipt checked) | /admin/orders drawer | `POST /api/admin/orders/:id/verify-payment` | payment verified; stock deducted; state confirmed | Same as online payment | Preparation |
| 4 | Admin | Reject receipt typed in error (manual only) | /admin/orders drawer | `POST /api/admin/orders/:id/reject-payment` | payment_records discrepancy (kept for audit) | none | Record again |

- **Success:** Order confirmed
- **Failure conditions:** "Resolve the payment discrepancy before confirming." when net received ≠ accepted total; "Reconfirm availability…" when the hold expired
- **Exceptions:** Duplicate bank reference refused (REFERENCE_CONFLICT)

```mermaid
sequenceDiagram
  actor A1 as Admin A
  actor A2 as Admin B
  participant F as Fendora
  A1->>F: Record observed bank receipt (reference, amount, note)
  F-->>A1: Receipt under review
  A2->>F: Verify against bank (bank checked)
  F->>F: Net received == accepted total? hold active? quote accepted?
  F-->>A2: Order confirmed, stock deducted
  Note over A1,A2: An admin who is the order's customer or vendor gets SELF_REVIEW
```

## W06 · Vendor declines (product unavailable)

- **Initiator:** Vendor
- **Initial screen:** /vendor/orders
- **Required information:** None
- **Status:** VERIFIED_LOCAL
- **Where admins are involved:** None

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Vendor | Tap Decline | /vendor/orders | `POST /api/vendor/orders/:id/decline` | state unavailable; reserved stock released if held | Customer "The requested product is unavailable. Open your order to review the next step." | Customer sees "Need help with this request?" |

- **Success:** Customer informed; no money taken
- **Failure conditions:** —
- **Exceptions:** No substitute/alternative suggestion feature exists; customer can browse, chat or open a support case.

```mermaid
flowchart LR
  A[checking_availability / reserved / awaiting_payment] -->|Vendor Decline| B[unavailable]
  B --> C[Customer notified: choose another product, chat or support]
```

## W07 · Vendor does not respond in time

- **Initiator:** System
- **Initial screen:** (automatic)
- **Required information:** VENDOR_RESPONSE_MINUTES (production 60)
- **Status:** IMPLEMENTED
- **Where admins are involved:** Operator follow-up

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | System | 5 minutes before the deadline | — | `worker produceNotifications` | reminder_sent=true | Vendor "Availability response needed" | — |
| 2 | System | At the deadline | — | `worker` | escalated_at set | All admins "Vendor response overdue … Do not promise availability without confirmation."; customer "Fendora is checking availability … you may review or cancel" | Admin follows up; customer may cancel |
| 3 | Admin | Follow up with vendor (outside the system or via notes) | /admin/operations (overdue list) | `GET /api/admin/operations` | — | — | Vendor can still confirm late |

- **Success:** Vendor confirms late or customer cancels
- **Failure conditions:** The request is not cancelled automatically
- **Exceptions:** No automatic reassignment to another vendor.

```mermaid
flowchart LR
  A[Request created: deadline = now + 60 min] --> B{5 min left?}
  B -->|yes| C[Vendor reminder]
  C --> D{Deadline passed and still checking?}
  D -->|yes| E[All admins: Vendor response overdue + customer: taking longer, may cancel]
  E --> F[Operator follow-up; vendor may still confirm; customer may cancel]
```

## W08 · Stock hold expires before payment

- **Initiator:** System
- **Initial screen:** (automatic)
- **Required information:** RESERVATION_MINUTES (production 60)
- **Status:** IMPLEMENTED
- **Where admins are involved:** None unless a late payment arrives (W12)

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | System | Hold passes its expiry (worker every 5 min, or lazily on next action) | — | `orders.expireBatch` | state back to checking_availability; reserved stock released; quote cleared; availability_deadline = now | Vendor "The stock hold expired. Check the request before acting." | Vendor must confirm again; customer must re-accept a new quote |

- **Success:** Request returns to the vendor
- **Failure conditions:** Payment attempts after expiry go to financial review instead of confirming
- **Exceptions:** —

```mermaid
flowchart LR
  A[reserved or awaiting_payment, stock held] -->|hold expiry passes| B[checking_availability]
  B --> C[Reserved stock released, quote cleared]
  C --> D[Vendor notified: reconfirm]
```

## W09 · Customer cancels before payment

- **Initiator:** Customer
- **Initial screen:** /orders/[id]
- **Required information:** None
- **Status:** VERIFIED_LOCAL
- **Where admins are involved:** None

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Customer | Tap Cancel request | /orders/[id] | `POST /api/orders/:id/cancel` | state cancelled; reserved stock released | Customer "Your request has been cancelled." | — |

- **Success:** Request cancelled
- **Failure conditions:** "Paid orders require a reviewed cancellation or refund." once paid
- **Exceptions:** —

```mermaid
flowchart LR
  A[checking / reserved / awaiting_payment / unavailable] -->|Customer Cancel request| B[cancelled]
  P[Paid order] -.->|not allowed: REMEDY_REQUIRED| X[Use cancellation/return review]
```

## W10 · Paid-order cancellation / return and refund

- **Initiator:** Customer
- **Initial screen:** /orders/[id]/remedy
- **Required information:** Kind (cancel before dispatch / return), reason 10–1000 chars
- **Status:** LIVE_REPORTED (refund drill 15–16 Dec); request step VERIFIED_LOCAL
- **Where admins are involved:** Approves, records refund, closes

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Customer | Send for Fendora review | /orders/[id]/remedy | `POST /api/orders/:id/request-remedy` | order_remedies requested; preparation and fulfilment blocked | Customer "Your cancellation or return request has been received." | Pending review |
| 2 | Admin | Approve or reject with note | /admin/orders drawer | `POST /api/admin/orders/:id/review-remedy` | remedy approved (refund limit = accepted total) / rejected | — | — |
| 3 | Admin | Refund in Paystack Dashboard or bank (outside Fendora) | Paystack Dashboard | `—` | — | — | Record it |
| 4 | Second admin | Record refund (reference, amount, bank-refund checked, payout acknowledged) | /admin/orders drawer | `POST /api/admin/orders/:id/record-refund` | payment_refunds row | Customer "Fendora recorded your completed refund…" | Close |
| 5 | Admin | Close remedy (stock inspected, restock quantity) — for returns the order must be marked returned with evidence first | /admin/orders drawer | `POST /api/admin/orders/:id/close-remedy` | state refunded; stock restored; hold cleared | Customer "Your order review has been resolved…"; vendor notified | — |

- **Success:** Order refunded and closed
- **Failure conditions:** "Record completed refunds of all remaining funds first."; "Dispatched goods need a return review."
- **Exceptions:** Vendor already paid → refund funded by Fendora until allocated (VENDOR_ALREADY_PAID); payout in progress blocks refund.

```mermaid
sequenceDiagram
  actor C as Customer
  actor A as Admin
  actor A2 as Second admin
  participant F as Fendora
  participant P as Paystack Dashboard
  C->>F: Request review (cancel before dispatch / return) + reason
  F-->>C: Received; fulfilment blocked
  A->>F: Approve (refund limit = accepted total) or Reject
  A->>P: Refund money (outside Fendora)
  A2->>F: Record refund (reference, amount, checks)
  A->>F: Close remedy (stock inspected, restock qty)
  F-->>C: Order refunded and closed
```

## W11 · Failed delivery

- **Initiator:** Admin
- **Initial screen:** /admin/orders drawer
- **Required information:** Note; for re-dispatch a new operator assignment and tracking reference
- **Status:** VERIFIED_LOCAL (failed state)
- **Where admins are involved:** Entirely admin-run

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Admin | Mark delivery failed | /admin/orders drawer | `POST /api/admin/orders/:id/delivery-failed` | state delivery_failed | Customer "Delivery could not be completed. Fendora will coordinate the next step."; vendor and admins notified | Resolve |
| 2 | Admin | Dispatch again, or record a return with evidence | /admin/orders drawer | `POST /api/admin/orders/:id/dispatch \| /returned` | out_for_delivery (attempts+1) \| returned | Customer notified | Delivered or remedy |

- **Success:** Delivered on retry or returned
- **Failure conditions:** —
- **Exceptions:** Who pays re-delivery is only modelled in the flagged logistics charges (W18).

```mermaid
flowchart LR
  O[out_for_delivery] -->|Admin: Delivery failed| DF[delivery_failed]
  DF -->|Admin: Dispatch again| O
  O -->|Admin: Delivered + proof| D[delivered]
  DF -->|Admin: Returned + proof| R[returned]
  O -->|Returned + proof| R
  D -->|Returned + proof| R
```

## W12 · Payment exception and financial hold

- **Initiator:** System
- **Initial screen:** (provider callback / webhook)
- **Required information:** Provider verification result
- **Status:** IMPLEMENTED (tests); not exercised live
- **Where admins are involved:** Mandatory admin review

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | System | Verify charge with provider; compare reference, amount (kobo) and currency NGN | — | `online-payments.ts complete` | payment_attempts succeeded | — | — |
| 2 | System | If amount/currency differ, a second distinct charge arrives, the provider id is linked elsewhere, or the order is no longer eligible (hold expired, quote changed, vendor/product/delivery/remedy) | — | `—` | order financial_hold=true; event online_payment_mismatch_received / duplicate_online_payment_received / online_payment_review_required; money kept, order not confirmed | Customer, vendor ("Do not start preparation") and admins alerted | Admin review |
| 3 | Admin | Reconcile (bank checked), correct receipt, or refund | /admin/orders drawer; /admin/operations | `POST reconcile / correct-receipt / record-refund` | hold cleared or refunded | — | — |

- **Success:** Hold resolved
- **Failure conditions:** Pending provider status: customer told "Do not pay again yet."
- **Exceptions:** Webhook failures retried by the worker; listed in Operations.

```mermaid
flowchart TD
  P[Provider says success] --> Q{Reference, amount and NGN match?}
  Q -->|no| H[Financial hold: mismatch]
  Q -->|yes| D{Already paid / provider id used elsewhere?}
  D -->|yes| H2[Financial hold: duplicate]
  D -->|no| E{Hold active, quote unchanged, vendor+product+delivery OK, no remedy?}
  E -->|no| H3[Financial hold: review required]
  E -->|yes| OK[confirmed, stock deducted, earning recorded]
  H & H2 & H3 --> R[Admin: reconcile / correct receipt / refund]
```

## W13 · Buyer–vendor chat and report

- **Initiator:** Customer
- **Initial screen:** /product/[slug] "Ask the vendor"
- **Required information:** Message (no phone numbers)
- **Status:** VERIFIED_LOCAL (chat); report review IMPLEMENTED
- **Where admins are involved:** Moderation of reported chats only

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Customer | Start conversation | /messages | `POST /api/chat` | chat_conversations, chat_messages | Vendor unread badge | — |
| 2 | Vendor | Reply (quick replies available) | /vendor/messages | `POST /api/vendor/chat/:id/messages` | chat_messages | Customer unread | — |
| 3 | Either | Report the conversation | /messages | `POST …/report` | chat_reports open | Admin queue | — |
| 4 | Admin | Dismiss, close or reopen | /admin/messages | `POST /api/admin/chat/reports/:id` | report reviewed; conversation closed/reopened | — | — |

- **Success:** Question answered inside Fendora
- **Failure conditions:** Phone numbers refused and repeat attempts flagged; rate limits
- **Exceptions:** Closed conversations refuse new messages.

```mermaid
flowchart LR
  C[Customer: Ask the vendor] --> M[Conversation] --> V[Vendor replies]
  M -->|phone number detected| X[Refused; repeats flagged]
  M -->|Report| R[Admin: dismiss / close / reopen]
```

## W14 · Customer support case

- **Initiator:** Customer
- **Initial screen:** /support
- **Required information:** Subject, message, optional related order
- **Status:** VERIFIED_LOCAL (create)
- **Where admins are involved:** Customer care

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Customer | Send case | /support | `POST /api/support` | support_cases open | Admins see Open support count | — |
| 2 | Admin | Reply / internal note / resolve | /admin/support | `POST /api/admin/support/:id` | case status waiting_customer / resolved | Customer notified | — |
| 3 | Customer | Reply in thread | /support/[id] | `POST /api/support/:id` | support_messages | — | — |

- **Success:** Case resolved
- **Failure conditions:** —
- **Exceptions:** Internal notes are never shown to the customer.

```mermaid
flowchart LR
  C[Customer: new case] --> O[open] -->|Admin reply| W[waiting_customer] -->|Customer reply| O
  O -->|Resolve| R[resolved]
  O -->|Internal note| O
```

## W15 · Review and moderation

- **Initiator:** Customer
- **Initial screen:** /orders/[id] (delivered)
- **Required information:** Rating 1–5, text ≤1000
- **Status:** VERIFIED_LOCAL
- **Where admins are involved:** Moderation

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Customer | Rate the delivered order | /orders/[id] | `POST /api/reviews/orders/:id` | product_reviews published | — | Shows on product and store |
| 2 | Admin | Take down / restore with 5–500 char note | /admin/reviews | `POST /api/admin/reviews/:id/remove\|restore` | status removed/published | — | — |

- **Success:** Review live
- **Failure conditions:** "You can rate this order after it has been delivered."
- **Exceptions:** A removed review cannot be edited by the customer.

```mermaid
flowchart LR
  D[delivered order] --> R[Customer review published] -->|Admin take down + note| X[removed] -->|Restore| R
```

## W16 · Promotion (promo code / flash sale)

- **Initiator:** Vendor or admin
- **Initial screen:** /vendor/promotions or /admin/promotions
- **Required information:** Code or sale name, discount, dates, products (sale), limits
- **Status:** VERIFIED_LOCAL
- **Where admins are involved:** Optional platform promotions

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Vendor/Admin | Create code or flash sale | promotions page | `POST …/promotions/codes \| flash-sales` | promotions rows | — | — |
| 2 | Customer | Enter code at Calculate my total, or request during a live sale | /orders/[id]/checkout | `auto-quote {promoCode}` | promo_redemptions; quote details discount/flashSale | — | Accept quote |

- **Success:** Discount applied to product price
- **Failure conditions:** PROMO_EXPIRED / PROMO_MINIMUM / PROMO_USED_UP / PROMO_ALREADY_USED
- **Exceptions:** Vendor promotions are funded by the vendor; admin ones by Fendora.

```mermaid
flowchart LR
  V[Vendor or admin creates code / flash sale] --> Q[Customer: Calculate my total with code]
  Q --> D{valid? started? not expired? min spend? uses left? first use?}
  D -->|yes| T[Discount on product subtotal in quote]
  D -->|no| E[PROMO_* error message]
```

## W17 · Vendor payout (switched off)

- **Initiator:** Admin
- **Initial screen:** /admin/payouts
- **Required information:** Vendor agreement accepted, verified bank account, delivery verified, release window passed, no holds
- **Status:** FLAGGED_OFF (ledger partly exercised locally; paying is off)
- **Where admins are involved:** Finance team

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | System | Payment verified → earning recorded (commission v2) | — | `payoutHook` | vendor_earnings earnings_pending | — | — |
| 2 | Second admin | Verify delivery with evidence (not the person who marked delivered) | /admin/payouts | `verify-delivery` | delivery_verified | — | — |
| 3 | Admin | Verify bank account (identity checked) | /admin/payouts → Bank accounts | `accounts/:id/review` | payout account verified | Vendor told | — |
| 4 | Admin | Create payout for vendor | /admin/payouts | `POST payouts` | payout pending_approval | — | — |
| 5 | Approver (PAYOUT_APPROVER_IDS, second person) | Approve, then record bank transfer as paid (or failed/cancel) | /admin/payouts | `approve / paid / failed / cancel` | payout paid; ledger journals | Vendor sees Paid to you | — |

- **Success:** Vendor paid
- **Failure conditions:** Many guards: PAYOUT_LEDGER_OFF, agreement not published, bank unverified, FOUR_EYES
- **Exceptions:** Refund allocation, holds, recoveries.

```mermaid
stateDiagram-v2
  [*] --> earnings_pending: payment verified
  earnings_pending --> delivery_verified: second admin verifies delivery
  delivery_verified --> payout_eligible: release window (48 h) and no holds
  payout_eligible --> payout_processing: payout approved
  payout_processing --> payout_paid
  payout_processing --> payout_failed
  payout_paid --> payout_reversed
  earnings_pending --> payout_on_hold
  delivery_verified --> payout_on_hold
  payout_on_hold --> payout_eligible: hold released
  earnings_pending --> refund_pending
  earnings_pending --> order_cancelled
  earnings_pending --> disputed
```

## W18 · Logistics shipment chain (switched off)

- **Initiator:** Admin
- **Initial screen:** /admin/logistics
- **Required information:** Provider, rate card, parcel facts, route verification, quote, provider acceptance
- **Status:** FLAGGED_OFF
- **Where admins are involved:** Logistics operations

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Admin | Open shipment for an order and provider | /admin/logistics | `POST orders/:id/shipment` | shipments awaiting_* | — | — |
| 2 | Admin | Parcel facts, verify route, quote, risk approval, provider acceptance | /admin/logistics shipment detail | `POST shipments/:id/parcel…` | quote / acceptance | — | ready_for_payment |
| 3 | Vendor | Parcel checklist (8 tasks with photos) | /vendor/orders | `POST vendor/logistics/shipments/:id/preparation` | shipment_preparation_entries | — | ready_for_pickup |
| 4 | Admin | Rider assigned, collected, in transit, delivered pending verification, delivery verified (delivery code check) | /admin/logistics | `transition, delivery-code` | custody events | Customer sees progress and code | — |

- **Success:** Delivery verified with chain of custody
- **Failure conditions:** PROVIDER_INACTIVE; terms unconfirmed
- **Exceptions:** Charges, incidents, invoices, retention purge.

```mermaid
stateDiagram-v2
  [*] --> awaiting_vendor_confirmation
  awaiting_vendor_confirmation --> awaiting_logistics_quotation
  awaiting_logistics_quotation --> awaiting_logistics_acceptance
  awaiting_logistics_acceptance --> ready_for_payment
  ready_for_payment --> paid
  paid --> preparing_parcel
  preparing_parcel --> ready_for_pickup
  ready_for_pickup --> rider_assigned
  rider_assigned --> collected
  collected --> in_transit
  in_transit --> delivered_pending_verification
  delivered_pending_verification --> delivery_verified
  in_transit --> delivery_failed
  delivery_failed --> return_requested
  return_requested --> returned
  in_transit --> incident_under_investigation
  awaiting_vendor_confirmation --> cancelled
```

## W19 · Vendor closes and reopens the store

- **Initiator:** Vendor
- **Initial screen:** /vendor/settings
- **Required information:** None
- **Status:** VERIFIED_LOCAL (setting shown)
- **Where admins are involved:** None

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Vendor | Close my store for now | /vendor/settings | `POST /api/vendor/store-status` | vendor_store_status accepting_orders=false | — | New requests refused: "This vendor is not taking orders right now…" |

- **Success:** Store paused for new requests
- **Failure conditions:** —
- **Exceptions:** Existing requests continue.

```mermaid
flowchart LR
  O[Open: accepting orders] -->|Close my store for now| C[Closed: new requests refused VENDOR_CLOSED, chat refused]
  C -->|Open again| O
```

## W20 · Vendor suspension and reinstatement

- **Initiator:** Admin
- **Initial screen:** /admin/vendors
- **Required information:** Review note
- **Status:** IMPLEMENTED
- **Where admins are involved:** Trust & safety

| # | Actor | Action | Screen | Backend | Database change | Notifications | Next |
|---|---|---|---|---|---|---|---|
| 1 | Admin | Suspend access | /admin/vendors | `review decision suspended` | vendor role/access removed | Vendor notified | — |
| 2 | Admin | Reinstate access | /admin/vendors | `review decision approved` | access restored | Vendor emailed | — |

- **Success:** Access changed
- **Failure conditions:** —
- **Exceptions:** Customers cannot be suspended.

```mermaid
flowchart LR
  A[approved vendor] -->|Admin: Suspend access + note| S[suspended: selling access removed]
  S -->|Admin: Reinstate access| A
```

