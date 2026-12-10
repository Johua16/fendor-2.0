-- Multiple product images (Stephen, 2026-12-06). products.image_path stays the cover image;
-- gallery_paths holds the extra images in the vendor's chosen order. Additive only: existing
-- listings keep their single image and get an empty gallery.
ALTER TABLE products ADD COLUMN gallery_paths text[] NOT NULL DEFAULT '{}'::text[];
ALTER TABLE products ADD CONSTRAINT products_gallery_paths_max CHECK (cardinality(gallery_paths) <= 7);
