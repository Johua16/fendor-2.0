-- Promo codes and flash sales (founder request 2026-12-02). Add-only: new tables, no changes to
-- existing rows. A NULL vendor_user_id means Fendora runs (and funds) it; otherwise the vendor runs
-- it on their own products and funds the discount.
CREATE TABLE flash_sales (
 id uuid PRIMARY KEY,
 vendor_user_id uuid REFERENCES users(id),
 created_by uuid NOT NULL REFERENCES users(id),
 title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 60),
 percent_off integer NOT NULL CHECK (percent_off BETWEEN 1 AND 90),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 stopped_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (ends_at > starts_at AND ends_at <= starts_at + interval '31 days')
);
CREATE TABLE flash_sale_products (
 sale_id uuid NOT NULL REFERENCES flash_sales(id),
 product_id uuid NOT NULL REFERENCES products(id),
 PRIMARY KEY (sale_id, product_id)
);
CREATE INDEX flash_sale_products_product_idx ON flash_sale_products(product_id);
CREATE TABLE promo_codes (
 id uuid PRIMARY KEY,
 code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{3,20}$'),
 vendor_user_id uuid REFERENCES users(id),
 created_by uuid NOT NULL REFERENCES users(id),
 kind text NOT NULL CHECK (kind IN ('percent','fixed')),
 value bigint NOT NULL CHECK ((kind='percent' AND value BETWEEN 1 AND 90) OR (kind='fixed' AND value BETWEEN 100 AND 9007199254740991)),
 min_subtotal_kobo bigint NOT NULL DEFAULT 0 CHECK (min_subtotal_kobo BETWEEN 0 AND 9007199254740991),
 max_redemptions integer CHECK (max_redemptions IS NULL OR max_redemptions > 0),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (ends_at IS NULL OR ends_at > starts_at)
);
-- One row per quote that used a code. A redemption only counts against limits while its quote is
-- the order's current quote (reserved/awaiting payment) or the order was paid, so expired or
-- re-quoted orders release their use without deleting anything.
CREATE TABLE promo_redemptions (
 id uuid PRIMARY KEY,
 promo_id uuid NOT NULL REFERENCES promo_codes(id),
 order_id uuid NOT NULL REFERENCES order_requests(id),
 quote_id uuid NOT NULL UNIQUE REFERENCES order_quotes(id),
 customer_id uuid NOT NULL REFERENCES users(id),
 discount_kobo bigint NOT NULL CHECK (discount_kobo > 0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX promo_redemptions_promo_idx ON promo_redemptions(promo_id);
