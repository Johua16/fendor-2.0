-- Vendor-customised storefronts (founder request 2026-12-01). Logo and banner reuse vendor-owned,
-- re-encoded 'product' uploads. Accent is any colour the vendor picks; NULL means Fendora's palette.
CREATE TABLE store_profiles (
 user_id uuid PRIMARY KEY REFERENCES users(id),
 headline text NOT NULL DEFAULT '' CHECK (char_length(headline) <= 60),
 tagline text NOT NULL DEFAULT '' CHECK (char_length(tagline) <= 120),
 accent text CHECK (accent IS NULL OR accent ~ '^#[0-9a-f]{6}$'),
 logo_id uuid REFERENCES uploads(id),
 banner_id uuid REFERENCES uploads(id),
 version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
 updated_at timestamptz NOT NULL DEFAULT now()
);
-- Optional "was" price shown crossed out. Only displayed when higher than the current price;
-- never used for quotes or payment.
ALTER TABLE product_variants ADD COLUMN compare_at_kobo bigint CHECK (compare_at_kobo IS NULL OR (compare_at_kobo > 0 AND compare_at_kobo <= 9007199254740991));
