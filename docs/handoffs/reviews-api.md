# Ratings and reviews API

Migration `server/db/015-product-reviews.sql` (add-only): table `product_reviews` and view
`product_rating_summary(product_id, average_rating, review_count)` counting published reviews only.
Until the migration is applied, the public endpoints return an empty summary instead of failing.

| Method | Path | Who | Result |
| --- | --- | --- | --- |
| GET | /api/products/:id/reviews?limit&after | public (live product) | `{ summary, reviews, nextCursor }` |
| GET | /api/stores/:slug/reviews?limit&after | public (approved store) | same, each review also has `product: {id,title}` |
| GET | /api/reviews/orders/:orderId | the order's customer | `{ eligible, reason, product, review }` |
| POST | /api/reviews/orders/:orderId | the order's customer | body `{ rating: 1-5, body?: string ≤1000, version? }` → `{ review }` |
| GET | /api/vendor/reviews?limit&after | approved vendor | own products' published reviews |
| GET | /api/admin/reviews?status=published\|removed&limit&after | admin | moderation list with order id and vendor |
| POST | /api/admin/reviews/:id/remove \| restore | admin | body `{ version, note (5-500 chars) }` |

`summary` is `{ average: number|null (1 decimal), count, breakdown: {"1".."5": count} }`. A public review is
`{ id, rating, body, author ("First L."), createdAt, edited }`. Pages are newest first, `limit` 1-50 (default 20),
`after` is the last review id of the previous page.

Errors: `NOT_DELIVERED` (409) before delivery, `REVIEW_REMOVED` (409) when editing a taken-down review,
`STALE_VERSION` (409) on a version mismatch, `UNKNOWN_FIELD` / `INVALID_INPUT` (400), 404 when the order
is not the caller's.
