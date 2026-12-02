-- Ratings and reviews (founder request 2026-12-02). Add-only: one new table and its indexes.
-- One review per delivered, payment-verified order, written by that order's customer.
-- Fendora can take a review down (status 'removed'); reviews are never deleted, so takedowns stay auditable.
CREATE TABLE product_reviews (
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL UNIQUE REFERENCES order_requests(id),
 product_id uuid NOT NULL REFERENCES products(id),
 vendor_user_id uuid NOT NULL REFERENCES users(id),
 customer_id uuid NOT NULL REFERENCES users(id),
 rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
 body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 1000),
 status text NOT NULL DEFAULT 'published' CHECK (status IN ('published','removed')),
 moderation_note text,
 moderated_by uuid REFERENCES users(id),
 moderated_at timestamptz,
 version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_reviews_product_idx ON product_reviews(product_id, created_at DESC) WHERE status='published';
CREATE INDEX product_reviews_vendor_idx ON product_reviews(vendor_user_id, created_at DESC) WHERE status='published';
CREATE INDEX product_reviews_customer_idx ON product_reviews(customer_id);
-- Shared read model for other features (shop search "minimum rating" filter and "top rated" sort).
-- Counts published reviews only.
CREATE VIEW product_rating_summary AS
 SELECT product_id, round(avg(rating)::numeric, 2) AS average_rating, count(*)::integer AS review_count
 FROM product_reviews WHERE status='published' GROUP BY product_id;
