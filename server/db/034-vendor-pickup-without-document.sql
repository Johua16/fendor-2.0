-- Founder decision 2026-12-22: vendors can save their pickup address and phone numbers before a business
-- document is approved, because riders need them. The document stays optional on this row.
-- Rollback: leave in place; the previous Worker always writes a document_id.
ALTER TABLE vendor_profiles ALTER COLUMN document_id DROP NOT NULL;
