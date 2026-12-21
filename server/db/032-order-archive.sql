-- 032: let an admin archive (hide) an order from the admin Orders list without deleting it.
-- Add-only: three nullable columns. Archived orders keep every payment, refund, ledger and
-- delivery record; customers and vendors still see their own orders. Rollback: leave in place
-- (unarchive clears them) or drop the three columns after a snapshot.
ALTER TABLE order_requests
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN archived_by uuid REFERENCES users(id),
  ADD COLUMN archive_note text;
ALTER TABLE order_requests ADD CONSTRAINT order_requests_archive_complete
  CHECK ((archived_at IS NULL) = (archived_by IS NULL) AND (archived_at IS NULL) = (archive_note IS NULL));
