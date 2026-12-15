-- Founder decision 2026-12-15: vendors control a simple open/closed switch instead of dated selling
-- windows. No row means open (the default). vendor_profiles.window_* stay for history but are no
-- longer enforced.
CREATE TABLE vendor_store_status (
 user_id uuid PRIMARY KEY REFERENCES users(id),
 accepting_orders boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
 updated_at timestamptz NOT NULL DEFAULT now()
);
