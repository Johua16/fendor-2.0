# Order tracking text updates (SMS / WhatsApp)

Customers can opt in to a text at each delivery step. Off until a provider is
configured (see `docs/environment-variables.md`). Migration
`017-order-tracking-messages.sql` adds `order_update_preferences` and
`order_message_outbox` (add-only).

| Method | Path | Auth | Result |
| --- | --- | --- | --- |
| GET | /api/account/order-updates | customer | `{ available, channels: ('sms'\|'whatsapp')[], preference: null \| { channel, phone (masked), enabled, version } }` |
| POST | /api/account/order-updates | customer | Body `{ enabled, channel?, phone?, version? }`. `phone` is required the first time; omit it to keep the saved number. `version` is required once a preference exists (409 `STALE_VERSION` otherwise). 503 `MESSAGES_UNAVAILABLE` while off; 400 `INVALID_PHONE` / `INVALID_CHANNEL`. |
| GET | /api/admin/order-messages | admin | `{ provider, channels, dailyLimit, pending?, failed?, sentToday?, subscribers? }` |

Rules:

- One preference per account; it applies to all of the customer's orders.
- Phone numbers are normalised to E.164 (Nigerian `080…` becomes `+234…`) and
  sealed with `OUTBOX_KEY`. Only a masked number is ever returned.
- Texts are queued by the notification producer, one per order event, for:
  payment verified, prepare, ready, dispatch, delivery-failed, delivered.
- Copy contains the 8-character order reference, the step, the dispatch
  tracking reference, and the `/orders/<id>/delivery` link. No prices, gift or
  recipient details.
- Delivery runs in the scheduled worker and the post-request fast path. Failed
  sends retry with backoff up to 5 attempts; texts older than 12 hours are
  dropped (`STALE`) so customers never get out-of-order updates after an
  outage; `ORDER_MESSAGES_DAILY_LIMIT` defers the rest to the next day.
- A texting failure never blocks in-app or email notifications.
