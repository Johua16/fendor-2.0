# API contracts and integration status

Foundation endpoints:

| Method | Path | Result |
| --- | --- | --- |
| GET | /api/health | 200: { service: "fendor", status: "running", stage: "foundation" } |
| GET | /api/ready | 200 after configuration, migrations and both order timing policies; otherwise 503 |

Identity and vendor approval endpoints are implemented in the accounts feature branch; see [identity contract](identity-api.md) and [setup](../identity-setup.md). The catalogue feature branch adds [vendor listing, product moderation and public browsing APIs](catalogue-api.md). The orders feature branch adds [customer requests and stock reservations](orders-api.md). The checkout feature branch adds [Fendor quotes, customer acceptance and offline bank-receipt verification](checkout-api.md). The payment-exceptions branch adds [recorded refunds and net receipt reconciliation](payment-exceptions-api.md). Controlled hosted payment behavior is documented in the [online payment contract](online-payments-api.md). Customer [wishlists and back-in-stock alerts](wishlist-api.md) were added on 2 December 2026. Ratings and reviews are documented in the [reviews contract](reviews-api.md). Opt-in SMS/WhatsApp delivery updates are in [order tracking messages](order-tracking-messages-api.md). Buyer and vendor messaging is in the [chat contract](chat-api.md). Logistics (shipments, provider terms, rate cards, delivery quotes and custody, behind `LOGISTICS_ENABLED`) is in the [logistics contract](logistics-api.md). Fulfilment and paid-order remedies remain unimplemented. The legacy backend is not the new API contract. Health does not imply readiness.

Before each feature, jointly specify method/path, input/output types, validation errors, authentication/session handling, role and ownership checks, state transitions, pagination and retry/idempotency behaviour. Record accepted contracts here; mark drafts as proposals.

Frontend can develop against matching explicit mocks before integration. Mock state is not production authentication, stock or payment verification. Never fall back to simulated success after a real request fails.

Use integer kobo for NGN and integer quantities. Browser values are untrusted; server recomputes totals and checks inventory. Domain state names are in server/src/order.ts. Its actor argument represents authenticated identity loaded by future server code, not an accepted client payload.

Database-backed identity and the initial catalogue are implemented on their respective feature branches. Persistent order requests and transactional stock holds are implemented on the orders feature branch. Next increments: notifications, quotes and verified offline payment. Inventory concurrency, payment evidence, idempotency and atomic audit events remain implementation requirements, not features completed by the pure domain transition function.
