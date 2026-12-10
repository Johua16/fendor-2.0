-- "Our story" on vendor storefronts (Stephen, 2026-12-10): a short, vendor-written introduction
-- shown on the public store page. Additive with a default, so the previous Worker keeps working.
BEGIN;
ALTER TABLE store_profiles ADD COLUMN story text NOT NULL DEFAULT '' CHECK (char_length(story) <= 600);
COMMIT;
