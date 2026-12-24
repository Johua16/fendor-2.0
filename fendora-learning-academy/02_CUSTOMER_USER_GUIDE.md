# 02 — Customer user guide

How a customer uses Fendora today (audited commit `0cd7d51`). Labels in **bold** are the exact on-screen words. Screenshots referenced are in [screenshots/customer/](screenshots/customer/) and were taken with fictional demo data.

> Launch delivery area: **Abuja**. The site shows "PUBLIC BETA · Gifts delivered across Abuja · Stock confirmed before you pay".

## 1. Create an account and sign in
1. Open **Create an account** (`/signup`). Choose **Customer**, enter full name, email, a password of at least 12 characters (typed twice) and tick "I agree to Fendora’s Terms, Privacy Notice." Tap **Create account**. ([signup-desktop.jpg](screenshots/customer/signup-desktop.jpg))
2. Fendora emails a verification link. Open it to reach **Verify your email**. If it did not arrive, use **Resend verification link** (check Spam).
3. Sign in on **Welcome back** (`/login`). You stay signed in for 7 days on that browser.
4. Forgot your password? **Forgot password?** → **Send reset link** → **Create new password** → **Password created**.

There is no screen yet to change your name, email or password while signed in, and customers have no notification settings apart from text updates (which are not available yet).

## 2. Find a gift
- **Home** (`/`): hero with real vendor products, **Browse popular categories**, **Deals worth discovering**, **Popular right now**. The **Subscribe** box at the bottom only shows a thank-you message; it does not subscribe you.
- **Shop** (`/shop`): category chips (Flowers, Cakes, Hampers, Personalised gifts, Fashion, Home, Other), price bands (Under ₦10,000 … Over ₦50,000), minimum/maximum price, **Rating** (4★ & up, 3★ & up), **Sort by** (Popular, Newest, Price low→high, high→low, Top rated) and **Apply**.
- **Search**: the header search box searches products.
- **Vendor stores** (`/stores`): "Shop by vendor" with **Find a vendor**. Each store (`/store/<name>`) shows the vendor’s banner, story, products (filter, search, sort), reviews and "How ordering from … works".

## 3. Look at a product
The product page shows photos, price (and crossed-out original price when on sale), rating, **Ask the vendor**, vendor card ("APPROVED MARKETPLACE VENDOR"), **Product details**, **Availability and fulfilment** and **Customer reviews**.
- **Save to wishlist** keeps it in **Saved** (`/saved`, up to 200). Out-of-stock products offer a back-in-stock alert.
- **How should this be prepared?** **Standard order** (product only) or **Prepare as a gift** (adds a gift message of up to 180 characters with a live preview; packaging is chosen later).
- Quantity: up to 10 per order. Then **Add to cart** or **Request to order**.

## 4. Send availability requests (no payment yet)
1. **My Cart** (`/cart`) lists items by vendor ("Vendor will confirm this exact item and quantity"). The cart is kept in this browser, not your account.
2. **Continue to order request** → **Send your products for confirmation** (`/orders/new`). Tap **Send N availability request(s)**. Each product becomes its own request so one unavailable vendor does not block the others.
3. Each vendor sees only the product and quantity, never your recipient, payment or delivery details. The vendor has **60 minutes** to respond. If they are late, Fendora is alerted and you are told you may wait or cancel.

## 5. Add gift and recipient details (while the vendor checks)
On the request page tap **Add gift and recipient details** (`/orders/<id>/delivery`):
- Recipient name, occasion, relationship, gift message, packaging preference.
- **Full delivery address** (include house number and a landmark), **Delivery city / area** (must match a supported area), recipient phone, instructions.
- Delivery type: **standard**, **scheduled** (give a preferred time) or **surprise** (the rider calls *you*, the sender, never the recipient). Choose who the rider calls and whether a recipient photo may be taken.
- You cannot book a guaranteed date: "Delivery timing is coordinated by Fendora".
- Details can be changed only until payment is recorded.

## 6. Checkout
When the vendor confirms you see **Your product is available** and **Continue to checkout**. The exact stock is held for **60 minutes**.
1. On **Review the complete order amount** choose packaging (e.g. No packaging ₦0, Gift wrap, Premium gift box) and optionally a **Promo code**.
2. Tap **Calculate my total**. The quote shows product subtotal, discount, packaging, delivery (fixed price for the area) and **Total**.
3. Tap **Accept this quote**. "Acceptance does not mean payment has been received." Any later change creates a new quote you must accept again.

## 7. Pay
- **Secure online checkout** opens Paystack (naira). After paying you return to Fendora, which checks the payment with Paystack itself: "A redirect or screenshot is not confirmation. Only Fendora’s server verification confirms the order."
- If Paystack still says pending: "Do not pay again yet."
- If online payment is not open you see "Online payments are being connected … Do not pay a vendor directly."
- If the hold expired before you paid, the vendor must confirm again and you must accept a new quote.

## 8. Follow the order
- **Order requests** (`/orders`) and each request page show the current status and four progress steps. See 07 for every status.
- **Notifications** (`/notifications`) and email give updates (they may take up to about 5 minutes).
- **Track delivery** shows tracking reference, attempts and whether delivery evidence was recorded; **Refresh order status** reloads it.
- Text/WhatsApp updates: not available yet.

## 9. After delivery
- **Rate your gift**: 1–5 stars and up to 1,000 characters; you can **Edit review** later. Only delivered orders can be reviewed.

## 10. Cancelling and problems
- **Before payment:** **Cancel request** on the request page.
- **After payment:** **Request cancellation or return** → **Cancellation and return review** (`/orders/<id>/remedy`): choose **Cancel before dispatch** (only while still with the vendor) or **Return or post-dispatch review**, explain why (10+ characters), **Send for Fendora review**. Fendora decides; approved refunds are paid back through Paystack/bank and then recorded on your order.
- **Product unavailable:** the request says **Need help with this request?** — choose another product, ask the vendor or contact support.

## 11. Messages and help
- **Messages** (`/messages`): chat with vendors, with quick questions ("Is this available?", "Can you deliver in Abuja on my chosen date?" …). Phone numbers cannot be shared. Use **Report** for problems.
- **Customer care** (`/support`): your notifications, your support cases and **How can we help?** (optional related order, subject, message). Email: officialfendora@gmail.com.
- **Help centre** (`/help`) and policies: Terms, Privacy, Refunds and cancellations, Returns and remedies.

## 12. On your phone
Install Fendora from the browser banner (it works like an app), use the bottom menu (Home, Shop, Saved, Cart, Account) and switch light/dark theme.
