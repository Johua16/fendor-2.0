# Catalogue API — first implementation contract

Branch: `codex/vendor-catalogue`, dependent on the accounts/vendor approval PR. Endpoint contract for frontend review and integration; this does not change the agreed screen ownership. No UI screens are included. Account API cookie, same-origin POST, JSON, body limit, no-store and error conventions apply.

## Vendor self-publishing (founder decision, 2026-12-01)

This replaces the moderation journey below wherever they differ. Approved vendors publish their own listings; Fendora no longer approves each product. Fendora controls vendor approval, payment, checkout and delivery, and monitors listings.

- `POST /api/vendor/products/:id/submit` now **publishes**: draft, paused or legacy `under_review` → `approved` (live). An image is still required. A vendor's own pending product image is marked approved when the listing is published; product image uploads are approved on upload (they are decoded and re-encoded). Verification documents still wait for admin review.
- Editing a live (`approved`) or `paused` listing keeps its status, so changes to a live listing are public immediately. Editing a draft or a taken-down listing leaves it in `draft`. Reserved stock still blocks edits.
- `rejected` now means **taken down by Fendora**. Publishing it returns `409 TAKEN_DOWN`; the vendor must edit it first (→ draft), then publish.
- Admin review decisions: `rejected` (take down) from draft, under_review, approved or paused; `paused` from approved; `approved` only from legacy `under_review`. A note is required and the vendor is notified by app and email.
- Each publish creates an in-app notification (no email) for every administrator, linked to `/admin/products`.
- New errors: `409 TAKEN_DOWN`, `409 IMAGE_REJECTED` (the attached image was rejected). `IMAGE_REVIEW_PENDING` is no longer returned.
- `GET /api/admin/activity` (admin only): `{summary:{liveProducts,publishedToday,awaitingPayment,paidToday,paidTodayKobo,financialHolds},deliveries:[...],events:[...]}`. `events` is the latest 100 order events and product events, newest first. `deliveries` lists paid orders in confirmed, preparing, ready_for_dispatch, out_for_delivery or delivery_failed, plus orders delivered in the last 7 days, with zone, delivery date, tracking reference and attempts. No customer name, phone, address, email or payment reference is returned. "Today" is Lagos time. Shown at `/admin/activity`.

## Listing journey (original moderation flow, superseded above)

Approved vendor creates a draft → submits → Fendor administrator approves or rejects → only approved products of currently approved vendors appear publicly. A vendor can pause an approved or pending listing. Admin can pause an approved listing. Editing any listing returns it to draft and removes public visibility until a fresh approval. Rejected/paused listings can be resubmitted. Suspension hides all that vendor's products immediately, including direct detail requests. Reviewers cannot approve their own products.

Submitting or resubmitting a listing creates an in-app notification and email job for every verified administrator, linked to `/admin/products`. Approval and rejection notify the vendor and link to `/vendor/products`. Draft creation alone does not alert administrators because a draft is not ready for moderation.

This first slice has one purchasable variant per listing. Do not build a multiple-size/colour editor against these endpoints yet. Category keys are `flowers`, `cakes`, `hampers`, `personalised-gifts`, `fashion`, `home`, `other`; confirm display labels against the approved designs.

## Routes

| Method | Path | Result |
|---|---|---|
| GET | /api/products | Public list, filters and pagination |
| GET | /api/products/:id | Public product; 404 if not visible |
| GET | /api/vendor/products | Own products; approved vendor session required |
| GET | /api/vendor/products/:id | Own product with management fields |
| POST | /api/vendor/products | Create draft; 201 `{product}` |
| POST | /api/vendor/products/:id/edit | Replace editable content; `{product}` |
| POST | /api/vendor/products/:id/submit | Submit for review; `{product}` |
| POST | /api/vendor/products/:id/pause | Hide listing; `{product}` |
| GET | /api/admin/products | All products for administrator review |
| GET | /api/admin/products/:id | Full management details for review |
| POST | /api/admin/products/:id/review | Review or pause; `{product}` |

No public creation or status-setting endpoint exists. Server loads the actor and ownership from the session; never send vendorId, userId, role, status or reservedQuantity.

### Create body / edit body

Create requires exactly these editable fields. Edit requires all of them plus the latest integer `version` (full replacement, not PATCH):

```json
{
  "title": "Celebration hamper",
  "description": "A selection of gifts in a presentation box.",
  "category": "hampers",
  "imagePath": "/media/catalogue/hamper.webp",
  "sku": "HAMPER-1",
  "priceKobo": 2500000,
  "stockQuantity": 5
}
```

Price is a positive safe integer in NGN kobo; stock is an integer 0–2,147,483,647. Title 2–160 characters, description 10–4,000, SKU 1–80. SKU is unique per vendor. Images may be null in draft, but are required for submission. Only `/media/catalogue/<letters-digits-underscore-hyphen>.(jpg|jpeg|png|webp)` paths are accepted. No external URLs, SVG, data URLs or HTML. API does not upload, fetch or validate the actual image file. Fendor must provision the image in `apps/web/public/media/catalogue/` and check it during approval; use immutable filenames. Media upload/storage and automated media validation are not delivered here. Render title/description as plain text, never HTML.

Submit/pause body: `{"version":0}`. Review body: `{"version":1,"decision":"approved","note":"Reviewed content and image"}`. Decisions: `approved`/`rejected` only from under_review; `paused` only from approved. Review note required, 1–1,000 characters. Each change increments version and records an audit event in the same transaction.

### Response shapes

Lists: `{products:[...],nextCursor:string|null}`. Detail/mutations: `{product:{...}}`.

Public product: `id,title,description,category,imagePath,variantId,priceKobo,currency:"NGN",availability:"confirmation_required",vendor:{name,storeSlug}`.

Vendor/admin product adds `status,version,reviewNote,sku,stockQuantity,reservedQuantity`. Only the approved vendor's business name and store slug are public (storefronts, 2026-12-01). No vendor contact, address, user id, registration information, documents or stock quantities are exposed publicly. A product's price is the product price only, not an accepted quote including packaging/delivery.

### Filtering and pagination

All list routes accept `limit` (default 20, maximum 50), `after` (nextCursor from previous page), `category`, and `q` (literal case-insensitive title substring, maximum 100 characters). Vendor/admin lists also accept `status`. Results use ascending UUID keyset order; no popularity or recency ranking is implied. Pagination is not a frozen snapshot: new listings may require a refresh. Unknown or repeated query parameters are rejected.

Shop search (2026-12-02): `q` also matches the description and the approved vendor's business name. Lists accept `minPriceKobo` / `maxPriceKobo` (whole kobo, inclusive; min must not exceed max), `minRating` (1-5) and `sort` = `default` (UUID keyset, as above) | `newest` | `popular` (verified-paid orders) | `price_asc` | `price_desc` | `rating`. For any sort other than `default`, `nextCursor` is a position (digits) rather than an id, capped at about 10,000 results. The response also returns `ratingsAvailable`: `false` until the ratings feature's `product_rating_summary` view exists, in which case `minRating` matches nothing and `rating` sort falls back to `popular`. When it is `true`, each listed product carries `rating: {average,count}` or `null`. There is no location filter: delivery is Abuja only for now (founder, 2 Dec 2026).

### Error and retry behaviour

- 400: invalid field, image required, invalid filters, unknown fields.
- 401: missing/expired session. 403: wrong role, unapproved vendor, self-review.
- 404: hidden/missing product or another vendor's product.
- 409 `STALE_VERSION`: reload before offering to reapply edits. Do not silently overwrite.
- 409 `SKU_EXISTS`: SKU already in use. A lost create response must be reconciled by refreshing own listings; creation is not idempotent and must not be blindly retried.
- 409 `INVALID_STATE`: refresh the current state.
- 409 `ACTIVE_RESERVATIONS`: editing is blocked until reservations are resolved through Fendor. Pausing hides the listing but does not cancel existing orders/reservations.
- 503: configuration/database failure; no simulated success.

Stock quantity is vendor-reported, not a guarantee or a reservation. Zero stock may still appear as confirmation_required; do not label it in stock or offer instant checkout. No order, reservation, payment or dispatch is created by these routes. Stock freshness, multiple variants, image upload, inventory reservation and checkout remain subsequent increments.

## Public vendor storefronts (2026-12-01)

| Method | Path | Purpose |
|---|---|---|
| GET | /api/stores | Directory of approved vendors with at least one live product: `{stores:[{name,slug,verifiedSince,productCount}]}`, ordered by name, max 200 |
| GET | /api/stores/:slug | `{store:{name,slug,verifiedSince},products:[public product],nextCursor}`; accepts `limit` (1-50, default 50) and `after` |

A slug is `<business-name>-<first 6 hex of the vendor id>` (`src/lib/store-slug.ts`). The id suffix decides the lookup, so links survive a rename; the response carries the canonical slug and the page redirects to it. A store is visible only while the application is `approved` and the user holds the vendor role, using the same gate as public products; otherwise 404. `verifiedSince` is the latest approval time. Pages: `/stores` and `/store/<slug>`.

## Store branding and sale prices (2026-12-01)

| Method | Path | Purpose |
|---|---|---|
| GET | /api/vendor/store | Own branding `{headline,tagline,accent,logoPath,bannerPath,version}`; approved vendor only |
| POST | /api/vendor/store | Replace branding with the same fields plus latest `version`; 409 `STALE_VERSION` on conflict |

`accent` is null (Fendora's palette, the default) or any `#rrggbb` colour; text on it is chosen black or white for contrast. `logoPath`/`bannerPath` are null or `/api/media/<id>` of the vendor's own approved product-purpose upload (`POST /api/uploads?purpose=product`). Text is trimmed, control characters removed; headline ≤60, tagline ≤120. Public `store` objects now include `headline,tagline,accent,logoPath,bannerPath`; store detail products include `badge` (`bestseller`, `new` or null). Branding images are served publicly only while the vendor is approved.

Products accept optional `compareAtKobo` on create/edit (null or an integer above `priceKobo`). Public products include `compareAtKobo` only when it is above the current price. Migration `014-store-branding.sql` adds `store_profiles` and `product_variants.compare_at_kobo`.

