# Buyer and vendor chat API (accepted, 2 December 2026)

Server code: `apps/web/src/lib/server/chat.ts` (service) and `http-chat.ts` (routes). Schema: `server/db/019-buyer-vendor-chat.sql`.
All routes need a signed-in, email-verified session (`fendor_session`); POSTs need `Origin == APP_ORIGIN` and a JSON body. Unknown fields return 400 `UNKNOWN_FIELD`.

| Method | Path | Who | Body / result |
| --- | --- | --- | --- |
| GET | /api/chat | customer | `{ conversations: ChatSummary[] }` (latest 100) |
| POST | /api/chat | customer | `{ storeSlug? , productId?, message, requestId }` → 201 `{ id, masked }`. Starts, or continues, the one conversation with that store. |
| GET | /api/chat/:id | customer (member) | `ChatThread` (latest 200 messages); marks it read |
| POST | /api/chat/:id/messages | customer (member) | `{ message, requestId }` → 201 `{ id, masked }` |
| POST | /api/chat/:id/report | customer (member) | `{ reason }` (5–1000) → 201 `{ id, status: "open" }` |
| GET | /api/vendor/chat | approved vendor | as customer list |
| GET | /api/vendor/chat/:id | approved vendor (member) | `ChatThread` |
| POST | /api/vendor/chat/:id/messages | approved vendor (member) | `{ message, requestId }` |
| POST | /api/vendor/chat/:id/report | approved vendor (member) | `{ reason }` |
| GET | /api/admin/chat/reports | admin | `{ reports: ChatReport[] }` (open first, latest 100) |
| GET | /api/admin/chat/:id | admin | `ChatThread` — only for reported conversations (404 otherwise); audited as `chat_viewed` |
| POST | /api/admin/chat/reports/:id | admin | `{ decision: "dismiss" \| "close" \| "reopen", note }` (note ≥ 5 chars to close) |

- `ChatSummary`: `{ id, status, store: { name, slug }, customer (first name), product: { id, title } | null, preview, lastMessageAt, unread }`.
- `ChatThread`: `{ id, status, closedReason, store, customer, product, reported, messages: [{ id, mine, from: "customer"|"vendor", body, masked, createdAt }] }`.
- No user ids, emails, phone numbers or addresses are returned to either side.
- Messages are 1–2000 characters. Phone numbers (7+ digits), emails, links and @handles are replaced with `[number hidden]`, `[email hidden]`, `[link hidden]`, `[handle hidden]` before storage; `masked` says when that happened.
- `requestId` (UUID) makes sends idempotent per author: a retry returns the same result; reusing it for different text returns 409 `IDEMPOTENCY_CONFLICT`.
- Errors: 404 `NOT_FOUND` (not a member / no such store), 409 `CONVERSATION_CLOSED`, 409 `STORE_UNAVAILABLE` (store suspended), 429 `RATE_LIMITED` (30 messages / 10 min; 20 new conversations / day), 403 `SELF_REVIEW` for an operator who is a member.
- Notifications: the other side gets an in-app notification and at most one email per conversation per hour, without the message text. Reports notify all admins.
