-- Customer wishlists and "notify me when back in stock" alerts (founder request 2026-12-02).
-- Add-only: two new tables, no changes to existing rows.
CREATE TABLE wishlist_items (
 user_id uuid NOT NULL REFERENCES users(id),
 product_id uuid NOT NULL REFERENCES products(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id,product_id)
);
CREATE INDEX wishlist_items_product_idx ON wishlist_items(product_id);
-- One open alert per customer and product. notified_at is set when the worker sends the alert;
-- cancelled_at when the customer turns it off. Closed rows stay as history.
CREATE TABLE restock_alerts (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users(id),
 product_id uuid NOT NULL REFERENCES products(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 notified_at timestamptz,
 cancelled_at timestamptz,
 CHECK (notified_at IS NULL OR cancelled_at IS NULL)
);
CREATE UNIQUE INDEX restock_alerts_open_idx ON restock_alerts(user_id,product_id) WHERE notified_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX restock_alerts_pending_product_idx ON restock_alerts(product_id,created_at) WHERE notified_at IS NULL AND cancelled_at IS NULL;
