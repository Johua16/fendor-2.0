# Wishlist and back-in-stock alerts API

Added 2 December 2026 (migration `015-wishlists-restock-alerts.sql`). All endpoints need a
signed-in, email-verified customer session. Writes are POST with `Origin == APP_ORIGIN` and
accept only `{ "productId": "<uuid>" }`.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/wishlist` | `{ items: [{ productId, savedAt, product }], restockAlerts: [productId] }`. `product` is the public catalogue shape, or `null` when the listing is no longer public (paused, taken down, vendor suspended). |
| POST | `/api/wishlist` | Saves a public product (idempotent). `404 NOT_FOUND` if not public, `409 WISHLIST_FULL` above 200 products. |
| POST | `/api/wishlist/remove` | Removes it (idempotent). |
| POST | `/api/restock-alerts` | Turns on a back-in-stock alert. Only for a public product that is sold out; otherwise `409 IN_STOCK`. One open alert per customer and product. |
| POST | `/api/restock-alerts/cancel` | Turns the open alert off. |

## Stock signal

Public products now carry `availability: "out_of_stock"` when stock minus active reservations is
zero, and `"confirmation_required"` otherwise. Quantities stay private. Customers can still send an
availability request for a sold-out product; the vendor confirms stock as before.

## Sending alerts

`produceRestockAlerts` runs in the scheduled operations worker (every 5 minutes) and in the
after-write fast path. It finds open alerts whose product is public and has unreserved stock,
sends one in-app notification plus one email per alert (through the existing outbox, linking to
`/product/<id>`), and closes the alert (`notified_at`). This covers every way stock returns:
vendor edits, expired holds and cancellations. A customer who wants another alert turns it on
again.

## Device list

Signed-out visitors keep the existing browser-only saved list (`fendor-saved:v1`). When they sign
in, the client copies those items to the account wishlist and clears the device copy; listings
that are no longer public are dropped.
