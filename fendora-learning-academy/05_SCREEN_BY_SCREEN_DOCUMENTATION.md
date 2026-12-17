# 05 — Screen-by-screen documentation

58 screens (routes) catalogued across public, customer, vendor and admin areas. Observed interface elements were captured automatically from the rendered pages with fictional data (desktop 1440×900; phone = iPhone 13 emulation). Machine-readable copy: [screen-inventory.json](screen-inventory.json).

Common to every shopper page: top bar ("PUBLIC BETA · Gifts delivered across Abuja · Stock confirmed before you pay", Help & Support, Sell on Fendora), header search, Account/Help/Messages/Cart, category menu, footer (Shopping, Selling, Customer care, Trust & policies, support email), theme switch, and on phones the bottom menu (Home, Shop, Saved, Cart, Account). Vendor pages share the vendor sidebar; admin pages share the admin sidebar (see 03 and 04).

## Public and signed-out screens

### S-P01 · Home

- **Route:** `/`
- **Purpose:** Discover gifts: hero, categories, deals, popular products, newsletter box
- **Navigation:** Logo / bottom menu Home
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C06,C07
- **Backend:** `GET /api/products`
- **Important states:** Hero loading skeleton; empty catalogue falls back to brand photos
- **Headings seen:** Find Your Next Favourite Thing; Browse popular categories; Deals worth discovering; Chocolate Celebration Cake; Abuja Family Hamper; Personalised Name Mug; Adire Silk Scarf; Red Rose Celebration Bouquet; Lavender Calm Candle Set; Popular right now; Fresh approved products; Made for thoughtful gifting; From a thoughtful idea to a coordinated delivery; 1. Choose an approved product
- **Buttons seen:** Previous slide; Next slide; Curated; Gifting; Vendors; Add to cart; Subscribe
- **Fields seen:** Search Fendora; Email address
- **Screenshots:** [home-desktop.jpg](screenshots/customer/home-desktop.jpg), [home-phone.jpg](screenshots/customer/home-phone.jpg)

### S-P02 · Shop (full collection)

- **Route:** `/shop`
- **Purpose:** Browse and filter all live products
- **Navigation:** Header MARKETPLACE / bottom menu Shop
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C08,C09
- **Backend:** `GET /api/products`
- **Important states:** No-results state
- **Headings seen:** Thoughtful gifts from vendors we’ve checked; The full collection; Red Rose Celebration Bouquet; Personalised Name Mug; Abuja Family Hamper; Chocolate Celebration Cake; Adire Silk Scarf; Lavender Calm Candle Set; Stay in the loop; SHOPPING; SELLING; CUSTOMER CARE; TRUST & POLICIES
- **Buttons seen:** Flowers; Cakes; Hampers; Personalised gifts; Fashion; All products; Home; Other; Apply; Under ₦10,000; ₦10,000 – ₦25,000; ₦25,000 – ₦50,000; Over ₦50,000; Add to cart; Subscribe
- **Fields seen:** Sort by Popular Newest Price: low to high Price: high to low Top rated; Minimum price in naira; Maximum price in naira; Rating Any rating 4★ & up 3★ & up; Email address
- **Screenshots:** [shop-desktop.jpg](screenshots/customer/shop-desktop.jpg), [shop-phone.jpg](screenshots/customer/shop-phone.jpg)

### S-P03 · Vendor stores directory

- **Route:** `/stores`
- **Purpose:** Find a vendor store
- **Navigation:** Header "Vendor stores"
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C10
- **Backend:** `GET /api/stores`
- **Headings seen:** Shop by vendor; Bloom & Bow Abuja (demo); Golden Oven Cakes (demo); SHOPPING; SELLING; CUSTOMER CARE; TRUST & POLICIES
- **Fields seen:** Find a vendor
- **Screenshots:** [stores-desktop.jpg](screenshots/customer/stores-desktop.jpg), [stores-phone.jpg](screenshots/customer/stores-phone.jpg)

### S-P04 · Vendor storefront

- **Route:** `/store/[slug]`
- **Purpose:** A vendor’s branded store page
- **Navigation:** Stores directory, product vendor card, shared links/QR
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C11,C14
- **Backend:** `GET /api/stores/:slug`
- **Important states:** Store not found page
- **Headings seen:** Flowers and keepsakes for every Abuja celebration; Bloom & Bow Abuja (demo); Meet Bloom & Bow Abuja (demo); Shop Bloom & Bow Abuja (demo); Adire Silk Scarf; Red Rose Celebration Bouquet; Lavender Calm Candle Set; What customers say about Bloom & Bow Abuja (demo); How ordering from Bloom & Bow Abuja (demo) works; Choose and request; Bloom & Bow Abuja (demo) confirms; Pay and relax; SHOPPING; SELLING
- **Buttons seen:** All 3; Fashion 1; Flowers 1; Home 1; Add to cart
- **Fields seen:** Search this store; Sort Featured Price: low to high Price: high to low
- **Screenshots:** [store-desktop.jpg](screenshots/customer/store-desktop.jpg), [store-phone.jpg](screenshots/customer/store-phone.jpg)

### S-P05 · Product details

- **Route:** `/product/[slug]`
- **Purpose:** Inspect a product and start a request
- **Navigation:** Product cards
- **Permission:** none (sign-in needed to request)
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C12,C13,C14,C15
- **Backend:** `GET /api/products/:id`
- **Important states:** Product not found page; out of stock shows Notify me
- **Headings seen:** Red Rose Celebration Bouquet; PRODUCT HIGHLIGHTS; Bloom & Bow Abuja (demo); FULFILMENT; Product details; Availability and fulfilment; Customer reviews; SHOPPING; SELLING; CUSTOMER CARE; TRUST & POLICIES
- **Buttons seen:** Save to wishlist; Standard order Product only; Prepare as a gift Packaging confirmed later; −; +; Add to cart; Request to order
- **Screenshots:** [product-desktop.jpg](screenshots/customer/product-desktop.jpg), [product-phone.jpg](screenshots/customer/product-phone.jpg), [product-signed-in-desktop.jpg](screenshots/customer/product-signed-in-desktop.jpg), [product-signed-in-phone.jpg](screenshots/customer/product-signed-in-phone.jpg), [product-gift-option-desktop.jpg](screenshots/customer/product-gift-option-desktop.jpg), [product-gift-option-phone.jpg](screenshots/customer/product-gift-option-phone.jpg)

### S-P06 · Cart

- **Route:** `/cart`
- **Purpose:** Review items before sending availability requests
- **Navigation:** Header Cart / bottom menu Cart
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C17
- **Backend:** `local storage`
- **Important states:** Empty cart
- **Headings seen:** Your cart is waiting for something special; SHOPPING; SELLING; CUSTOMER CARE; TRUST & POLICIES
- **Screenshots:** [cart-empty-desktop.jpg](screenshots/customer/cart-empty-desktop.jpg), [cart-empty-phone.jpg](screenshots/customer/cart-empty-phone.jpg), [cart-with-item-desktop.jpg](screenshots/customer/cart-with-item-desktop.jpg), [cart-with-item-phone.jpg](screenshots/customer/cart-with-item-phone.jpg)

### S-P07 · Sign in

- **Route:** `/login`
- **Purpose:** Sign in
- **Navigation:** Header Account
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C03
- **Backend:** `POST /api/auth/login`
- **Important states:** Wrong password error
- **Headings seen:** Welcome back
- **Buttons seen:** Show; Sign in
- **Fields seen:** Email address; Password Show
- **Screenshots:** [login-desktop.jpg](screenshots/customer/login-desktop.jpg), [login-phone.jpg](screenshots/customer/login-phone.jpg)

### S-P08 · Create account

- **Route:** `/signup`
- **Purpose:** Register as customer or vendor
- **Navigation:** Sign in page; Sell on Fendora
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C01
- **Backend:** `POST /api/auth/signup`
- **Important states:** Terms not ticked error
- **Headings seen:** Create an account
- **Buttons seen:** Customer; Vendor; Show; Create account
- **Fields seen:** Full name; Email address; Password Show Use at least 12 characters.; Confirm password; I agree to Fendora’s Terms, Privacy Notice.
- **Screenshots:** [signup-desktop.jpg](screenshots/customer/signup-desktop.jpg), [signup-phone.jpg](screenshots/customer/signup-phone.jpg)

### S-P09 · Forgot password

- **Route:** `/forgot-password`
- **Purpose:** Request reset link
- **Navigation:** Sign in page
- **Permission:** none
- **Status:** IMPLEMENTED — Implemented — not runtime-verified in this audit
- **Features:** C04
- **Backend:** `POST /api/auth/forgot-password`
- **Headings seen:** Forgot password?
- **Buttons seen:** Send reset link
- **Fields seen:** Email address
- **Screenshots:** [forgot-password-desktop.jpg](screenshots/customer/forgot-password-desktop.jpg), [forgot-password-phone.jpg](screenshots/customer/forgot-password-phone.jpg)

### S-P10 · Create new password

- **Route:** `/reset-password`
- **Purpose:** Set a new password from email link
- **Navigation:** Email link
- **Permission:** reset token
- **Status:** IMPLEMENTED — Implemented — not runtime-verified in this audit
- **Features:** C04
- **Backend:** `POST /api/auth/reset-password`
- **Important states:** Invalid/expired link
- **Headings seen:** Create new password
- **Buttons seen:** Show; Reset password
- **Fields seen:** New password Show Use at least 12 characters.; Confirm password
- **Screenshots:** [reset-password-desktop.jpg](screenshots/customer/reset-password-desktop.jpg), [reset-password-phone.jpg](screenshots/customer/reset-password-phone.jpg)

### S-P11 · Verify your email

- **Route:** `/verify-email`
- **Purpose:** Confirm email / resend link
- **Navigation:** Email link; after signup
- **Permission:** token
- **Status:** IMPLEMENTED — Implemented — not runtime-verified in this audit
- **Features:** C02
- **Backend:** `POST /api/auth/verify-email`
- **Headings seen:** Verify your email
- **Buttons seen:** Resend verification link
- **Fields seen:** Email address
- **Screenshots:** [verify-email-desktop.jpg](screenshots/customer/verify-email-desktop.jpg), [verify-email-phone.jpg](screenshots/customer/verify-email-phone.jpg)

### S-P12 · Password created

- **Route:** `/password-created`
- **Purpose:** Confirmation after reset
- **Navigation:** After reset
- **Permission:** none
- **Status:** IMPLEMENTED — Implemented — not runtime-verified in this audit
- **Features:** C04
- **Backend:** none
- **Headings seen:** Password created
- **Screenshots:** [password-created-desktop.jpg](screenshots/customer/password-created-desktop.jpg), [password-created-phone.jpg](screenshots/customer/password-created-phone.jpg)

### S-P13 · Choose how to use Fendora

- **Route:** `/welcome`
- **Purpose:** Customer or vendor choice
- **Navigation:** Footer / signup
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C01
- **Backend:** none
- **Headings seen:** How would you like to use Fendora?; I’m a customer; I’m a vendor
- **Screenshots:** [welcome-desktop.jpg](screenshots/customer/welcome-desktop.jpg), [welcome-phone.jpg](screenshots/customer/welcome-phone.jpg)

### S-P14 · Help centre

- **Route:** `/help`
- **Purpose:** Help topics and policy links
- **Navigation:** Header Help & Support
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C35
- **Backend:** none
- **Headings seen:** What do you need help with?; Before payment; After payment; Order problem; Account access; Policies and service rules
- **Screenshots:** [help-desktop.jpg](screenshots/customer/help-desktop.jpg), [help-phone.jpg](screenshots/customer/help-phone.jpg)

### S-P15 · Marketplace terms

- **Route:** `/policies/terms`
- **Purpose:** Terms of Service
- **Navigation:** Footer
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C35
- **Backend:** none
- **Headings seen:** Fendora Terms of Service; Who we are and acceptance; Our role; vendors and couriers; Accounts and accurate information; Product listings, availability and substitutions; Pricing, currency and payments; Delivery, surprises and recipients; Cancellations, returns, refunds and complaints; Gift messages, intellectual property and prohibited use; Vendors and third-party services; Service availability and liability; Privacy, security and communications; Governing law, disputes and contact; Vendor-specific terms and commission transparency
- **Screenshots:** [policy-terms-desktop.jpg](screenshots/customer/policy-terms-desktop.jpg), [policy-terms-phone.jpg](screenshots/customer/policy-terms-phone.jpg)

### S-P16 · Privacy notice

- **Route:** `/policies/privacy`
- **Purpose:** Privacy Policy
- **Navigation:** Footer
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C35
- **Backend:** none
- **Headings seen:** Fendora Privacy Policy; Who controls your personal data; Information we collect; Where the information comes from; Why we process information and our legal bases; Special rules for gift recipients; Who receives information; International processing and transfers; Security measures; How long we keep personal data; Cookies and optional tracking; Your privacy rights; Children and sensitive information; Automated processing, marketing and updates
- **Screenshots:** [policy-privacy-desktop.jpg](screenshots/customer/policy-privacy-desktop.jpg), [policy-privacy-phone.jpg](screenshots/customer/policy-privacy-phone.jpg)

### S-P17 · Refunds and cancellations

- **Route:** `/policies/refunds`
- **Purpose:** Returns, refunds and complaints policy
- **Navigation:** Footer
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C35
- **Backend:** none
- **Headings seen:** Returns, refunds and complaints policy; Purpose, audience and overriding law; Before payment: availability and pricing; Cancellation after payment; Product problems; perishables and personalised items; Lost, damaged, delayed and misdelivered parcels; Customer complaint procedure; Refund method, time and records; Vendor settlement adjustments; Fraud and abuse safeguards; Escalation and consumer authority
- **Screenshots:** [policy-refunds-desktop.jpg](screenshots/customer/policy-refunds-desktop.jpg), [policy-refunds-phone.jpg](screenshots/customer/policy-refunds-phone.jpg)

### S-P18 · Returns and remedies

- **Route:** `/policies/returns`
- **Purpose:** Short guide to remedies
- **Navigation:** Footer
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C35
- **Backend:** none
- **Headings seen:** When an order does not go as planned; Start with the affected order; What we review; What happens next; Read the complete policy
- **Screenshots:** [policy-returns-desktop.jpg](screenshots/customer/policy-returns-desktop.jpg), [policy-returns-phone.jpg](screenshots/customer/policy-returns-phone.jpg)

### S-P19 · Vendor agreement

- **Route:** `/policies/vendor-agreement`
- **Purpose:** Vendor Marketplace Agreement and Commission Schedule
- **Navigation:** Footer SELLING
- **Permission:** none
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C35
- **Backend:** none
- **Headings seen:** Vendor Marketplace Agreement and Commission Schedule; Parties, application and definitions; Appointment; independent businesses; Eligibility and onboarding; Accurate listings, stock and pricing; Commission and the agreed commercial basis; Scope of deductions and transparent statements; Payment collection and settlement; Vendor preparation and handover to courier; Customer rights; returns, refunds and claims; Data protection, confidentiality and solicitation; Licences, product safety and intellectual property; Complaints, warranties and accountability; Commission changes, policy versions and re-acceptance
- **Screenshots:** [policy-vendor-agreement-desktop.jpg](screenshots/customer/policy-vendor-agreement-desktop.jpg), [policy-vendor-agreement-phone.jpg](screenshots/customer/policy-vendor-agreement-phone.jpg)

### S-P20 · Private review access

- **Route:** `/review-access`
- **Purpose:** Code gate for private review mode
- **Navigation:** Direct link only
- **Permission:** code
- **Status:** DISABLED — Implemented but disabled
- **Features:** C46
- **Backend:** `POST /api/review-access`
- **Important states:** Redirects to home while REVIEW_ACCESS_CODE is unset
- **Headings seen:** Find Your Next Favourite Thing; Browse popular categories; Deals worth discovering; Chocolate Celebration Cake; Abuja Family Hamper; Personalised Name Mug; Adire Silk Scarf; Red Rose Celebration Bouquet; Lavender Calm Candle Set; Popular right now; Fresh approved products; Made for thoughtful gifting; From a thoughtful idea to a coordinated delivery; 1. Choose an approved product
- **Buttons seen:** Previous slide; Next slide; Curated; Gifting; Vendors; Add to cart; Subscribe
- **Fields seen:** Search Fendora; Email address
- **Screenshots:** [review-access-desktop.jpg](screenshots/customer/review-access-desktop.jpg), [review-access-phone.jpg](screenshots/customer/review-access-phone.jpg)

## Customer screens (signed in)

### S-C01 · Account hub

- **Route:** `/account`
- **Purpose:** Shortcuts, latest requests, saved count, sign out
- **Navigation:** Header Account / bottom menu Account
- **Permission:** customer
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C05
- **Backend:** `GET /api/auth/me`
- **Headings seen:** A little thought. A lot of meaning.; What would you like to do?; Track a request; Saved favourites (2); Your cart; Talk to Fendora; Your latest requests
- **Buttons seen:** Sign out
- **Screenshots:** [account-desktop.jpg](screenshots/customer/account-desktop.jpg), [account-phone.jpg](screenshots/customer/account-phone.jpg)

### S-C02 · Send your products for confirmation

- **Route:** `/orders/new`
- **Purpose:** Turn the cart into availability requests
- **Navigation:** Cart → Continue to order request
- **Permission:** customer
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C18
- **Backend:** `POST /api/orders`
- **Important states:** "Your cart has no products to request"
- **Headings seen:** Send your products for confirmation; Your cart has no products to request
- **Screenshots:** [order-request-builder-desktop.jpg](screenshots/customer/order-request-builder-desktop.jpg), [order-request-builder-phone.jpg](screenshots/customer/order-request-builder-phone.jpg), [order-new-desktop.jpg](screenshots/customer/order-new-desktop.jpg), [order-new-phone.jpg](screenshots/customer/order-new-phone.jpg)

### S-C03 · Order requests list

- **Route:** `/orders`
- **Purpose:** All of the customer’s requests and statuses
- **Navigation:** Account → Track a request; header
- **Permission:** customer
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C19
- **Backend:** `GET /api/orders`
- **Important states:** Signed-out prompt
- **Headings seen:** Order requests; Personalised Name Mug; Chocolate Celebration Cake; Red Rose Celebration Bouquet; Adire Silk Scarf; Lavender Calm Candle Set; Abuja Family Hamper; SHOPPING; SELLING; CUSTOMER CARE; TRUST & POLICIES; Sign in to view your requests
- **Screenshots:** [orders-desktop.jpg](screenshots/customer/orders-desktop.jpg), [orders-phone.jpg](screenshots/customer/orders-phone.jpg), [orders-list-desktop.jpg](screenshots/customer/orders-list-desktop.jpg), [orders-list-phone.jpg](screenshots/customer/orders-list-phone.jpg), [orders-signed-out-desktop.jpg](screenshots/customer/orders-signed-out-desktop.jpg), [orders-signed-out-phone.jpg](screenshots/customer/orders-signed-out-phone.jpg)

### S-C04 · Order request detail

- **Route:** `/orders/[id]`
- **Purpose:** Status, next step, progress, summary, review
- **Navigation:** Orders list, notifications
- **Permission:** customer (owner)
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C19,C28,C36
- **Backend:** `GET /api/orders/:id`
- **Important states:** One capture per order state
- **Headings seen:** Abuja Family Hamper; Tell us about your gift; Request progress; Request summary; Chocolate Celebration Cake; Your product is available; Adire Silk Scarf; Ready for payment; Lavender Calm Candle Set; Your order is confirmed; Personalised Name Mug; Red Rose Celebration Bouquet; Your review; Need help with this request?
- **Buttons seen:** Cancel request; Edit review
- **Screenshots:** [order-checking-availability-desktop.jpg](screenshots/customer/order-checking-availability-desktop.jpg), [order-checking-availability-phone.jpg](screenshots/customer/order-checking-availability-phone.jpg), [order-reserved-quoted-desktop.jpg](screenshots/customer/order-reserved-quoted-desktop.jpg), [order-reserved-quoted-phone.jpg](screenshots/customer/order-reserved-quoted-phone.jpg), [order-awaiting-payment-desktop.jpg](screenshots/customer/order-awaiting-payment-desktop.jpg), [order-awaiting-payment-phone.jpg](screenshots/customer/order-awaiting-payment-phone.jpg), [order-confirmed-desktop.jpg](screenshots/customer/order-confirmed-desktop.jpg), [order-confirmed-phone.jpg](screenshots/customer/order-confirmed-phone.jpg), [order-preparing-desktop.jpg](screenshots/customer/order-preparing-desktop.jpg), [order-preparing-phone.jpg](screenshots/customer/order-preparing-phone.jpg), [order-out-for-delivery-desktop.jpg](screenshots/customer/order-out-for-delivery-desktop.jpg), [order-out-for-delivery-phone.jpg](screenshots/customer/order-out-for-delivery-phone.jpg), [order-delivered-desktop.jpg](screenshots/customer/order-delivered-desktop.jpg), [order-delivered-phone.jpg](screenshots/customer/order-delivered-phone.jpg), [order-delivery-failed-desktop.jpg](screenshots/customer/order-delivery-failed-desktop.jpg), [order-delivery-failed-phone.jpg](screenshots/customer/order-delivery-failed-phone.jpg), [order-unavailable-desktop.jpg](screenshots/customer/order-unavailable-desktop.jpg), [order-unavailable-phone.jpg](screenshots/customer/order-unavailable-phone.jpg), [order-cancelled-desktop.jpg](screenshots/customer/order-cancelled-desktop.jpg), [order-cancelled-phone.jpg](screenshots/customer/order-cancelled-phone.jpg), [order-remedy-requested-desktop.jpg](screenshots/customer/order-remedy-requested-desktop.jpg), [order-remedy-requested-phone.jpg](screenshots/customer/order-remedy-requested-phone.jpg)

### S-C05 · Gift, recipient and delivery details + tracking

- **Route:** `/orders/[id]/delivery`
- **Purpose:** Save gift and recipient details; follow delivery
- **Navigation:** Order detail "Add gift and recipient details" / "Track delivery"
- **Permission:** customer (owner)
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C20,C21,C22,C26,C30,C31
- **Backend:** `POST /api/orders/:id/personalise, /delivery`
- **Important states:** Locked after payment ("Contact Fendor to change this delivery")
- **Headings seen:** Adire Silk Scarf; Gift and recipient details; Order tracking; Red Rose Celebration Bouquet
- **Buttons seen:** Refresh order status
- **Fields seen:** Occasion; Relationship; Packaging Choose packaging No packaging — ₦0 Gift wrap — ₦2,000 Premium gift box; Gift message Optional; Full delivery address Include the house or building number and a nearby landmark; Delivery city / area Area matched. Fendora will confirm the exact address, deliv; Recipient name; Recipient phone; Delivery instructions Optional; Nearby landmark Helps the rider find the door; Standard Delivered when the courier is in the area.; Scheduled Tell us when the recipient will be in.; Surprise The recipient is not called ahead. The rider calls you, and the parcel ; Your phone number for the rider Used only by Fendora and the courier for this de; The recipient is happy to appear in a delivery photo. Optional. Without this, th; Who should the rider call before arriving? The recipient Me (the sender)
- **Screenshots:** [delivery-awaiting-payment-desktop.jpg](screenshots/customer/delivery-awaiting-payment-desktop.jpg), [delivery-awaiting-payment-phone.jpg](screenshots/customer/delivery-awaiting-payment-phone.jpg), [delivery-delivered-desktop.jpg](screenshots/customer/delivery-delivered-desktop.jpg), [delivery-delivered-phone.jpg](screenshots/customer/delivery-delivered-phone.jpg)

### S-C06 · Checkout (review quote)

- **Route:** `/orders/[id]/checkout`
- **Purpose:** Calculate total, accept quote, pay
- **Navigation:** Order detail "Continue to checkout"
- **Permission:** customer (owner)
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C23,C24,C27,C37
- **Backend:** `POST auto-quote, accept-quote, pay`
- **Important states:** No provider configured: "Online payments are being connected"
- **Headings seen:** Review the complete order amount; Packaging and delivery; Secure online checkout
- **Buttons seen:** Calculate my total; Accept this quote
- **Fields seen:** Choose packaging Choose an option No packaging — ₦0 Gift wrap — ₦2,000 Premium g; Promo code (optional)
- **Screenshots:** [checkout-quoted-desktop.jpg](screenshots/customer/checkout-quoted-desktop.jpg), [checkout-quoted-phone.jpg](screenshots/customer/checkout-quoted-phone.jpg), [checkout-awaiting-payment-desktop.jpg](screenshots/customer/checkout-awaiting-payment-desktop.jpg), [checkout-awaiting-payment-phone.jpg](screenshots/customer/checkout-awaiting-payment-phone.jpg)

### S-C07 · Cancellation and return review

- **Route:** `/orders/[id]/remedy`
- **Purpose:** Ask Fendora to review a paid order
- **Navigation:** Order detail "Request cancellation or return"
- **Permission:** customer (owner)
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C29
- **Backend:** `POST request-remedy`
- **Important states:** Pending review state
- **Headings seen:** Cancellation and return review; Ask Fendora to review this order; How Fendora protects this process; Fendora review pending
- **Buttons seen:** Send for Fendora review
- **Fields seen:** Cancel before dispatch Available only while the paid order is still with the ven; Return or post-dispatch review Use this once the goods have entered delivery or ; Why are you requesting this review?
- **Screenshots:** [remedy-delivered-desktop.jpg](screenshots/customer/remedy-delivered-desktop.jpg), [remedy-delivered-phone.jpg](screenshots/customer/remedy-delivered-phone.jpg), [remedy-requested-desktop.jpg](screenshots/customer/remedy-requested-desktop.jpg), [remedy-requested-phone.jpg](screenshots/customer/remedy-requested-phone.jpg)

### S-C08 · Notifications

- **Route:** `/notifications`
- **Purpose:** All in-app updates
- **Navigation:** Account; header
- **Permission:** signed in
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C32
- **Backend:** `GET /api/notifications`
- **Headings seen:** Notifications
- **Buttons seen:** ● Fendora order update Request <id>: View your order for the latest update. 12/17/2026, ; ● Fendora order update Request <id>: Your product is available. Continue to checkout to ; ● Fendora order update Request <id>: Your order is ready for Fendora to arrange dispatch; ● Fendora order update Request <id>: Your order is being prepared. 12/17/2026, 10:13:29 ; ● Fendora order update Request <id>: Payment verified. Your order is confirmed and await; ● Fendora order update Request <id>: Your complete total is ready to review. 12/17/2026,; ● Fendora order update Request <id>: Your availability request has been received. 12/17/; ● Fendora order update Request <id>: Your order is out for delivery. 12/17/2026, 10:13:2; ● New message from a store Bloom & Bow Abuja (demo) replied to your message on Fendora. 12
- **Screenshots:** [notifications-desktop.jpg](screenshots/customer/notifications-desktop.jpg), [notifications-phone.jpg](screenshots/customer/notifications-phone.jpg)

### S-C09 · Messages

- **Route:** `/messages`
- **Purpose:** Chat with vendors
- **Navigation:** Header Messages; Ask the vendor
- **Permission:** customer
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C33
- **Backend:** `GET/POST /api/chat`
- **Headings seen:** Your messages; Bloom & Bow Abuja (demo)
- **Buttons seen:** Unread 0; All 1; B Bloom & Bow Abuja (demo) Red Rose Celebration Bouquet Yes, we can add a handwritten card; Report; Is this available?; Can you deliver in Abuja on my chosen date?; Can you add a gift note or special wrapping?; Can this be customised?; What sizes, colours or flavours do you have?; What is in the package?; Thank you!; Send
- **Fields seen:** Message
- **Screenshots:** [messages-desktop.jpg](screenshots/customer/messages-desktop.jpg), [messages-phone.jpg](screenshots/customer/messages-phone.jpg)

### S-C10 · Customer care

- **Route:** `/support`
- **Purpose:** Updates, support cases, new case form
- **Navigation:** Header Help & Support
- **Permission:** customer
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C34
- **Backend:** `GET/POST /api/support`
- **Headings seen:** Updates and support; Notifications; Your support cases; How can we help?
- **Buttons seen:** Fendora order update Request <id>: View your order for the latest update. 17 Dec 2026, 2; Fendora order update Request <id>: Your product is available. Continue to checkout to co; Fendora order update Request <id>: Your order is ready for Fendora to arrange dispatch. ; Fendora order update Request <id>: Your order is being prepared. 17 Dec 2026, 22:13; Fendora order update Request <id>: Payment verified. Your order is confirmed and awaitin; Fendora order update Request <id>: Your complete total is ready to review. 17 Dec 2026, ; Fendora order update Request <id>: Your availability request has been received. 17 Dec 2; Fendora order update Request <id>: Your order is out for delivery. 17 Dec 2026, 22:13; New message from a store Bloom & Bow Abuja (demo) replied to your message on Fendora. 17 D; Open support case
- **Fields seen:** Related order Optional General support Personalised Name Mug · 401aa966 Chocolat; Subject; Message
- **Screenshots:** [support-desktop.jpg](screenshots/customer/support-desktop.jpg), [support-phone.jpg](screenshots/customer/support-phone.jpg)

### S-C11 · Support conversation

- **Route:** `/support/[id]`
- **Purpose:** One support case thread
- **Navigation:** Customer care list
- **Permission:** customer (owner)
- **Status:** IMPLEMENTED — Implemented — not runtime-verified in this audit
- **Features:** C34
- **Backend:** `GET/POST /api/support/:id`
- **Important states:** Not captured
- **Screenshots:** not captured (see 14, limitations)

### S-C12 · Saved products

- **Route:** `/saved`
- **Purpose:** Wishlist
- **Navigation:** Bottom menu Saved; heart icons
- **Permission:** signed in for server list
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** C15
- **Backend:** `GET /api/wishlist`
- **Important states:** Nothing saved yet
- **Headings seen:** Products you want to revisit; Adire Silk Scarf; Abuja Family Hamper; Nothing saved yet
- **Buttons seen:** Add to cart; Remove
- **Screenshots:** [saved-desktop.jpg](screenshots/customer/saved-desktop.jpg), [saved-phone.jpg](screenshots/customer/saved-phone.jpg), [saved-signed-out-desktop.jpg](screenshots/customer/saved-signed-out-desktop.jpg), [saved-signed-out-phone.jpg](screenshots/customer/saved-signed-out-phone.jpg)

## Vendor screens

### S-V01 · Vendor application wizard

- **Route:** `/vendor/onboarding`
- **Purpose:** Apply to sell; see application status
- **Navigation:** Sell on Fendora; vendor signup
- **Permission:** verified account
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V01,V02
- **Backend:** `POST /api/vendor/application`
- **Important states:** Step 1 of 5; submitted; approved
- **Headings seen:** Your application is approved
- **Buttons seen:** Check application status
- **Screenshots:** [vendor-onboarding-start-desktop.jpg](screenshots/vendor/vendor-onboarding-start-desktop.jpg), [vendor-onboarding-start-phone.jpg](screenshots/vendor/vendor-onboarding-start-phone.jpg), [vendor-onboarding-submitted-desktop.jpg](screenshots/vendor/vendor-onboarding-submitted-desktop.jpg), [vendor-onboarding-submitted-phone.jpg](screenshots/vendor/vendor-onboarding-submitted-phone.jpg), [vendor-onboarding-desktop.jpg](screenshots/vendor/vendor-onboarding-desktop.jpg), [vendor-onboarding-phone.jpg](screenshots/vendor/vendor-onboarding-phone.jpg), [vendor-hub-not-approved-desktop.jpg](screenshots/vendor/vendor-hub-not-approved-desktop.jpg), [vendor-hub-not-approved-phone.jpg](screenshots/vendor/vendor-hub-not-approved-phone.jpg)

### S-V02 · Vendor overview

- **Route:** `/vendor`
- **Purpose:** Store link/QR, attention cards, metrics, recent requests
- **Navigation:** Vendor sidebar Overview
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V03
- **Backend:** `GET /api/vendor/orders, products`
- **Headings seen:** Welcome back, Bloom & Bow Abuja (demo); Your store link; Recent requests
- **Buttons seen:** Copy link; Download QR code
- **Screenshots:** [vendor-overview-desktop.jpg](screenshots/vendor/vendor-overview-desktop.jpg), [vendor-overview-phone.jpg](screenshots/vendor/vendor-overview-phone.jpg), [vendor-overview-pending-desktop.jpg](screenshots/vendor/vendor-overview-pending-desktop.jpg), [vendor-overview-pending-phone.jpg](screenshots/vendor/vendor-overview-pending-phone.jpg)

### S-V03 · Customise your store

- **Route:** `/vendor/store`
- **Purpose:** Logo, banner, headline, tagline, story, colour
- **Navigation:** Sidebar My store
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V04
- **Backend:** `GET/POST /api/vendor/store`
- **Headings seen:** Customise your store; Logo and banner; Headline and tagline; Our story; Store colour; Added automatically
- **Buttons seen:** Remove logo; Remove banner; Fendora colours; Save store
- **Fields seen:** Change logo Square image works best; Change banner Wide photo of your products, at least 1600 × 600; Headline 49/60 · shown large on your banner; Tagline 22/120 · keep it true: Fendora handles delivery and payment; Your story 79/600 · optional · leave a blank line between paragraphs; Custom #C2185B
- **Screenshots:** [vendor-store-desktop.jpg](screenshots/vendor/vendor-store-desktop.jpg), [vendor-store-phone.jpg](screenshots/vendor/vendor-store-phone.jpg)

### S-V04 · Products

- **Route:** `/vendor/products`
- **Purpose:** List, edit, pause listings
- **Navigation:** Sidebar Products
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V07,V08
- **Backend:** `GET /api/vendor/products`
- **Important states:** Edit panel with reserved-stock warning
- **Headings seen:** Products
- **Buttons seen:** Edit; Pause
- **Screenshots:** [vendor-products-desktop.jpg](screenshots/vendor/vendor-products-desktop.jpg), [vendor-products-phone.jpg](screenshots/vendor/vendor-products-phone.jpg), [vendor-product-edit-desktop.jpg](screenshots/vendor/vendor-product-edit-desktop.jpg)

### S-V05 · Add a new product

- **Route:** `/vendor/products/new`
- **Purpose:** Create and publish a listing
- **Navigation:** Products → Add New Product
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V05,V06
- **Backend:** `POST /api/vendor/products`
- **Headings seen:** Add a new product; Basic information; Image, price & inventory
- **Buttons seen:** Add photos; Save as draft; Publish now
- **Fields seen:** Product title; Category flowers cakes hampers personalised gifts fashion home other; Description; file; Price (NGN); Stock quantity; Original price before discount (optional) Shown crossed out next to your price. 
- **Screenshots:** [vendor-product-new-desktop.jpg](screenshots/vendor/vendor-product-new-desktop.jpg), [vendor-product-new-phone.jpg](screenshots/vendor/vendor-product-new-phone.jpg)

### S-V06 · Promo codes and flash sales

- **Route:** `/vendor/promotions`
- **Purpose:** Vendor-funded promotions
- **Navigation:** Sidebar Promotions
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V20
- **Backend:** `/api/vendor/promotions`
- **Headings seen:** Promo codes and flash sales; New flash sale; New promo code; Flash sales; Promo codes
- **Buttons seen:** Start flash sale; Create code; Pause code
- **Fields seen:** Sale name; Percent off; Starts; Ends; Adire Silk Scarf ₦25,000; Lavender Calm Candle Set ₦18,000; Red Rose Celebration Bouquet ₦35,000; Code 3 to 20 letters or numbers.; Discount type Percent off Naira off; Minimum spend (₦); Total uses; Ends (optional)
- **Screenshots:** [vendor-promotions-desktop.jpg](screenshots/vendor/vendor-promotions-desktop.jpg), [vendor-promotions-phone.jpg](screenshots/vendor/vendor-promotions-phone.jpg), [vendor-promotions-flash-sale-desktop.jpg](screenshots/vendor/vendor-promotions-flash-sale-desktop.jpg), [vendor-promotions-flash-sale-phone.jpg](screenshots/vendor/vendor-promotions-flash-sale-phone.jpg)

### S-V07 · Orders

- **Route:** `/vendor/orders`
- **Purpose:** Confirm availability, decline, prepare, mark ready, parcel checklist
- **Navigation:** Sidebar Orders
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V09,V10,V11
- **Backend:** `/api/vendor/orders`
- **Headings seen:** Orders
- **Buttons seen:** Start preparation; Parcel checklist
- **Screenshots:** [vendor-orders-desktop.jpg](screenshots/vendor/vendor-orders-desktop.jpg), [vendor-orders-phone.jpg](screenshots/vendor/vendor-orders-phone.jpg), [vendor-orders-pending-request-desktop.jpg](screenshots/vendor/vendor-orders-pending-request-desktop.jpg), [vendor-orders-pending-request-phone.jpg](screenshots/vendor/vendor-orders-pending-request-phone.jpg), [vendor-parcel-checklist-desktop.jpg](screenshots/vendor/vendor-parcel-checklist-desktop.jpg)

### S-V08 · Customer messages

- **Route:** `/vendor/messages`
- **Purpose:** Reply to customers
- **Navigation:** Sidebar Messages (unread badge)
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V13
- **Backend:** `/api/vendor/chat`
- **Headings seen:** Customer messages; Ngozi
- **Buttons seen:** Unread 0; All 1; N Ngozi Red Rose Celebration Bouquet Yes, we can add a handwritten card at no extra cost. ; Report; Hello! Thanks for your message. How can we help?; Yes, it is available. Tap “Request to order” and we will confirm stock straight away.; Sorry, this item is out of stock right now. Tap “Notify me” on the product page and Fendor; Yes, we can customise it. Add the details in your order request.; Yes, we can add a gift note and special wrapping.; Yes, we can deliver on your chosen date. Fendora confirms the delivery fee before you pay.; The price on the product page is the current price. Delivery and packaging are added at ch; Let me check and get back to you shortly.; Please keep payment on Fendora checkout so your order stays protected.; Thank you for shopping with us!; Send
- **Fields seen:** Message
- **Screenshots:** [vendor-messages-desktop.jpg](screenshots/vendor/vendor-messages-desktop.jpg), [vendor-messages-phone.jpg](screenshots/vendor/vendor-messages-phone.jpg)

### S-V09 · Customers

- **Route:** `/vendor/customers`
- **Purpose:** Customer activity by request
- **Navigation:** Sidebar Customers
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V14
- **Backend:** `GET /api/vendor/orders`
- **Headings seen:** Customers; Customer activity by request
- **Screenshots:** [vendor-customers-desktop.jpg](screenshots/vendor/vendor-customers-desktop.jpg), [vendor-customers-phone.jpg](screenshots/vendor/vendor-customers-phone.jpg)

### S-V10 · Sales dashboard

- **Route:** `/vendor/sales`
- **Purpose:** Sales, top products, orders, payout status
- **Navigation:** Sidebar Sales
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V15
- **Backend:** `GET /api/vendor/sales`
- **Headings seen:** Sales dashboard; Sales over time; Top products; Orders; Payout status
- **Buttons seen:** 7 days; 30 days; 90 days; 12 months; All time; 18 Nov: ₦0 from 0 paid orders; 19 Nov: ₦0 from 0 paid orders; 20 Nov: ₦0 from 0 paid orders; 21 Nov: ₦0 from 0 paid orders; 22 Nov: ₦0 from 0 paid orders; 23 Nov: ₦0 from 0 paid orders; 24 Nov: ₦0 from 0 paid orders; 25 Nov: ₦0 from 0 paid orders; 26 Nov: ₦0 from 0 paid orders; 27 Nov: ₦0 from 0 paid orders; 28 Nov: ₦0 from 0 paid orders; 29 Nov: ₦0 from 0 paid orders; 30 Nov: ₦0 from 0 paid orders; 1 Dec: ₦0 from 0 paid orders; 2 Dec: ₦0 from 0 paid orders
- **Screenshots:** [vendor-sales-desktop.jpg](screenshots/vendor/vendor-sales-desktop.jpg), [vendor-sales-phone.jpg](screenshots/vendor/vendor-sales-phone.jpg)

### S-V11 · Sales dashboard (duplicate route)

- **Route:** `/vendor/analytics`
- **Purpose:** Same component as /vendor/sales
- **Navigation:** Not in sidebar
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V15
- **Backend:** `GET /api/vendor/sales`
- **Headings seen:** Sales dashboard; Sales over time; Top products; Orders; Payout status
- **Buttons seen:** 7 days; 30 days; 90 days; 12 months; All time; 18 Nov: ₦0 from 0 paid orders; 19 Nov: ₦0 from 0 paid orders; 20 Nov: ₦0 from 0 paid orders; 21 Nov: ₦0 from 0 paid orders; 22 Nov: ₦0 from 0 paid orders; 23 Nov: ₦0 from 0 paid orders; 24 Nov: ₦0 from 0 paid orders; 25 Nov: ₦0 from 0 paid orders; 26 Nov: ₦0 from 0 paid orders; 27 Nov: ₦0 from 0 paid orders; 28 Nov: ₦0 from 0 paid orders; 29 Nov: ₦0 from 0 paid orders; 30 Nov: ₦0 from 0 paid orders; 1 Dec: ₦0 from 0 paid orders; 2 Dec: ₦0 from 0 paid orders
- **Screenshots:** [vendor-analytics-desktop.jpg](screenshots/vendor/vendor-analytics-desktop.jpg), [vendor-analytics-phone.jpg](screenshots/vendor/vendor-analytics-phone.jpg)

### S-V12 · Payments & Revenue

- **Route:** `/vendor/payments`
- **Purpose:** Earnings, fees, hold reasons, statement
- **Navigation:** Sidebar Payments & Revenue
- **Permission:** approved vendor
- **Status:** FLAGGED_OFF — Feature-flagged — off / unconfirmed in production
- **Features:** V16
- **Backend:** `GET /api/vendor/payouts/summary`
- **Important states:** With ledger off: "not switched on" view
- **Headings seen:** Payments & Revenue; Your sales
- **Screenshots:** [vendor-payments-desktop.jpg](screenshots/vendor/vendor-payments-desktop.jpg), [vendor-payments-phone.jpg](screenshots/vendor/vendor-payments-phone.jpg)

### S-V13 · Settings

- **Route:** `/vendor/settings`
- **Purpose:** Taking orders, readiness, pickup area, getting paid
- **Navigation:** Sidebar Settings
- **Permission:** approved vendor
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** V12,V17,V18,V21,V22
- **Backend:** `/api/vendor/profile, store-status, payouts/account`
- **Headings seen:** Settings; Taking orders; Verified business; Account security; Vendor readiness; Delivery pickup area; Getting paid; 1. Vendor agreement; 2. Bank account for payouts
- **Buttons seen:** Close my store for now; Save readiness settings; Save pickup area; Save bank account
- **Fields seen:** Primary phone; Backup phone; Pickup address; Business verification document Upload a document for Fendora review; Pickup area; Bank Choose your bank Access Bank Access Bank (Diamond) Ecobank Nigeria Fidelity; Account number; Account name Must be your name or your registered business name.
- **Screenshots:** [vendor-settings-desktop.jpg](screenshots/vendor/vendor-settings-desktop.jpg), [vendor-settings-phone.jpg](screenshots/vendor/vendor-settings-phone.jpg)

## Administrator screens (restricted)

### S-A01 · Operations overview

- **Route:** `/admin`
- **Purpose:** Metrics, priority queues, system health
- **Navigation:** Admin sidebar Overview
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A01
- **Backend:** `/api/admin/…`
- **Headings seen:** Operations overview; Priority queues; System health
- **Screenshots:** [admin-overview-desktop.jpg](screenshots/admin/admin-overview-desktop.jpg), [admin-overview-phone.jpg](screenshots/admin/admin-overview-phone.jpg)

### S-A02 · Live activity

- **Route:** `/admin/activity`
- **Purpose:** Delivery board and event feed
- **Navigation:** Sidebar Live activity
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A02
- **Backend:** `GET /api/admin/activity`
- **Headings seen:** Live activity; Delivery board; PAID · WAITING FOR VENDOR 2; VENDOR PREPARING 1; READY FOR PICKUP 1; OUT FOR DELIVERY 1; DELIVERY FAILED 1; DELIVERED (LAST 7 DAYS) 1; Activity feed
- **Buttons seen:** Everything; Orders, Payments & Delivery; Vendor Products
- **Screenshots:** [admin-activity-desktop.jpg](screenshots/admin/admin-activity-desktop.jpg), [admin-activity-phone.jpg](screenshots/admin/admin-activity-phone.jpg)

### S-A03 · Vendor applications

- **Route:** `/admin/vendors`
- **Purpose:** Approve / reject / suspend vendors
- **Navigation:** Sidebar Vendor applications
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A03
- **Backend:** `/api/admin/vendor-applications`
- **Headings seen:** Vendor applications; Golden Oven Cakes (demo); Bloom & Bow Abuja (demo)
- **Buttons seen:** Suspend access
- **Fields seen:** Review note
- **Screenshots:** [admin-vendors-desktop.jpg](screenshots/admin/admin-vendors-desktop.jpg), [admin-vendors-phone.jpg](screenshots/admin/admin-vendors-phone.jpg), [admin-vendors-pending-application-desktop.jpg](screenshots/admin/admin-vendors-pending-application-desktop.jpg)

### S-A04 · Products oversight

- **Route:** `/admin/products`
- **Purpose:** Pause / take down listings
- **Navigation:** Sidebar Products
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A05
- **Backend:** `/api/admin/products`
- **Headings seen:** Products
- **Buttons seen:** All 6; Live 6; Paused 0; Draft 0; Taken Down 0; Awaiting Review 0; Pause; Take down
- **Fields seen:** Review note
- **Screenshots:** [admin-products-desktop.jpg](screenshots/admin/admin-products-desktop.jpg), [admin-products-phone.jpg](screenshots/admin/admin-products-phone.jpg)

### S-A05 · Orders & finance

- **Route:** `/admin/orders`
- **Purpose:** Order list and order drawer (quote, receipts, fulfilment, refunds, remedies)
- **Navigation:** Sidebar Orders & finance
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A06,A07,A08,A09,A10
- **Backend:** `/api/admin/orders/…`
- **Headings seen:** Order operations
- **Buttons seen:** Open
- **Screenshots:** [admin-orders-desktop.jpg](screenshots/admin/admin-orders-desktop.jpg), [admin-orders-phone.jpg](screenshots/admin/admin-orders-phone.jpg), [admin-order-drawer-awaiting-payment-desktop.jpg](screenshots/admin/admin-order-drawer-awaiting-payment-desktop.jpg), [admin-order-drawer-remedy-desktop.jpg](screenshots/admin/admin-order-drawer-remedy-desktop.jpg), [admin-order-drawer-ready-desktop.jpg](screenshots/admin/admin-order-drawer-ready-desktop.jpg), [admin-order-drawer-out-desktop.jpg](screenshots/admin/admin-order-drawer-out-desktop.jpg), [admin-order-drawer-delivery-failed-desktop.jpg](screenshots/admin/admin-order-drawer-delivery-failed-desktop.jpg)

### S-A06 · Support cases

- **Route:** `/admin/support`
- **Purpose:** Reply, internal note, resolve
- **Navigation:** Sidebar Customer support
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A11
- **Backend:** `/api/admin/support`
- **Headings seen:** Support cases; Question about my delivery day
- **Buttons seen:** Reply to customer; Add internal note; Resolve
- **Fields seen:** Review note
- **Screenshots:** [admin-support-desktop.jpg](screenshots/admin/admin-support-desktop.jpg), [admin-support-phone.jpg](screenshots/admin/admin-support-phone.jpg)

### S-A07 · Ratings & reviews

- **Route:** `/admin/reviews`
- **Purpose:** Moderate reviews
- **Navigation:** Sidebar Reviews
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A12
- **Backend:** `/api/admin/reviews`
- **Headings seen:** Ratings & reviews; Live reviews
- **Buttons seen:** Live; Taken Down; Take down
- **Fields seen:** Moderation note
- **Screenshots:** [admin-reviews-desktop.jpg](screenshots/admin/admin-reviews-desktop.jpg), [admin-reviews-phone.jpg](screenshots/admin/admin-reviews-phone.jpg)

### S-A08 · Reported conversations

- **Route:** `/admin/messages`
- **Purpose:** Review reported chats
- **Navigation:** Sidebar Reported chats
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A13
- **Backend:** `/api/admin/chat/reports`
- **Important states:** Empty: no reports
- **Headings seen:** Reported conversations
- **Screenshots:** [admin-messages-desktop.jpg](screenshots/admin/admin-messages-desktop.jpg), [admin-messages-phone.jpg](screenshots/admin/admin-messages-phone.jpg)

### S-A09 · Operations & audit

- **Route:** `/admin/operations`
- **Purpose:** Exceptions, uploads, audit, zones, email, text updates
- **Navigation:** Sidebar Operations & audit
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A14,A23
- **Backend:** `/api/admin/operations…`
- **Headings seen:** Operations & audit; Payment exceptions; Recorded refunds; Pending secure uploads; Recent audit events; Customer text updates; Delivery coverage; Email delivery exceptions
- **Buttons seen:** Add active zone
- **Fields seen:** Review note; Zone name; State; City
- **Screenshots:** [admin-operations-desktop.jpg](screenshots/admin/admin-operations-desktop.jpg), [admin-operations-phone.jpg](screenshots/admin/admin-operations-phone.jpg)

### S-A10 · Logistics control centre

- **Route:** `/admin/logistics`
- **Purpose:** Shipments, providers, invoices, margin, retention
- **Navigation:** Sidebar bottom (only when LOGISTICS_ENABLED)
- **Permission:** admin
- **Status:** FLAGGED_OFF — Feature-flagged — off / unconfirmed in production
- **Features:** A18
- **Backend:** `/api/admin/logistics/…`
- **Important states:** Returns 404s with flag off
- **Headings seen:** Logistics control centre
- **Buttons seen:** Shipments; Providers & pricing; Invoices; Performance & margin; Data retention; ACTIVE 0; PENDING QUOTES 0; AWAITING PICKUP 0; IN DELIVERY 0; EXCEPTIONS 0; HIGH VALUE 0; VERIFIED 0; Open shipment; Active; Pending quotes; Awaiting pickup; In delivery; Exceptions; High value; Verified
- **Fields seen:** Order ID; Provider
- **Screenshots:** [admin-logistics-desktop.jpg](screenshots/admin/admin-logistics-desktop.jpg), [admin-logistics-phone.jpg](screenshots/admin/admin-logistics-phone.jpg), [admin-logistics-providers-pricing-desktop.jpg](screenshots/admin/admin-logistics-providers-pricing-desktop.jpg), [admin-logistics-invoices-desktop.jpg](screenshots/admin/admin-logistics-invoices-desktop.jpg), [admin-logistics-performance-margin-desktop.jpg](screenshots/admin/admin-logistics-performance-margin-desktop.jpg), [admin-logistics-data-retention-desktop.jpg](screenshots/admin/admin-logistics-data-retention-desktop.jpg)

### S-A11 · Vendor payouts

- **Route:** `/admin/payouts`
- **Purpose:** Earnings ledger and payouts
- **Navigation:** Sidebar bottom Vendor payouts
- **Permission:** admin (+ approver list for approvals)
- **Status:** FLAGGED_OFF — Feature-flagged — off / unconfirmed in production
- **Features:** A17
- **Backend:** `/api/admin/payouts/…`
- **Headings seen:** Vendor payouts
- **Buttons seen:** Overview; Earnings; Payouts; Bank accounts; Reconciliation; Agreement
- **Screenshots:** [admin-payouts-desktop.jpg](screenshots/admin/admin-payouts-desktop.jpg), [admin-payouts-phone.jpg](screenshots/admin/admin-payouts-phone.jpg), [admin-payouts-earnings-desktop.jpg](screenshots/admin/admin-payouts-earnings-desktop.jpg), [admin-payouts-payouts-desktop.jpg](screenshots/admin/admin-payouts-payouts-desktop.jpg), [admin-payouts-reconciliation-desktop.jpg](screenshots/admin/admin-payouts-reconciliation-desktop.jpg), [admin-payouts-agreement-desktop.jpg](screenshots/admin/admin-payouts-agreement-desktop.jpg)

### S-A12 · Packaging and delivery prices

- **Route:** `/admin/pricing`
- **Purpose:** Set rates, add packaging
- **Navigation:** Sidebar bottom
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A15
- **Backend:** `/api/admin/standard-prices`
- **Headings seen:** Packaging and delivery prices; Packaging; Delivery areas
- **Buttons seen:** Save rate; Add option
- **Fields seen:** Gift wrap; No packaging; Premium gift box; New packaging option; Price (NGN); Maitama · Abuja, FCT; Wuse · Abuja, FCT
- **Screenshots:** [admin-pricing-desktop.jpg](screenshots/admin/admin-pricing-desktop.jpg), [admin-pricing-phone.jpg](screenshots/admin/admin-pricing-phone.jpg)

### S-A13 · Promo codes and flash sales (platform)

- **Route:** `/admin/promotions`
- **Purpose:** Fendora-funded promotions
- **Navigation:** Sidebar bottom
- **Permission:** admin
- **Status:** VERIFIED_LOCAL — Implemented — runtime-verified locally (fictional data)
- **Features:** A16
- **Backend:** `/api/admin/promotions`
- **Headings seen:** Promo codes and flash sales; New flash sale; New promo code; Flash sales; Promo codes
- **Buttons seen:** Start flash sale; Create code; Pause code
- **Fields seen:** Sale name; Percent off; Starts; Ends; Adire Silk Scarf · Bloom & Bow Abuja (demo) ₦25,000; Lavender Calm Candle Set · Bloom & Bow Abuja (demo) ₦18,000; Red Rose Celebration Bouquet · Bloom & Bow Abuja (demo) ₦35,000; Abuja Family Hamper · Golden Oven Cakes (demo) ₦65,000; Chocolate Celebration Cake · Golden Oven Cakes (demo) ₦28,000; Personalised Name Mug · Golden Oven Cakes (demo) ₦9,000; Code 3 to 20 letters or numbers.; Discount type Percent off Naira off; Minimum spend (₦); Total uses; Ends (optional)
- **Screenshots:** [admin-promotions-desktop.jpg](screenshots/admin/admin-promotions-desktop.jpg), [admin-promotions-phone.jpg](screenshots/admin/admin-promotions-phone.jpg)

