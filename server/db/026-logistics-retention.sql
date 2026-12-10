-- Logistics PR 6 (add-only): evidence retention with legal holds.
-- Nothing is deleted by this migration. Purging is an admin action that is off unless
-- LOGISTICS_RETENTION_PURGE=true, previews first, and needs a typed confirmation.

-- Purged evidence keeps its row (for audit links) but its sealed image is overwritten.
ALTER TABLE uploads ADD COLUMN purged_at timestamptz;
ALTER TABLE shipments ADD COLUMN evidence_purged_at timestamptz;

-- A hold stops purging for a shipment (dispute, claim, legal request) until released.
CREATE TABLE logistics_legal_holds(
 id uuid PRIMARY KEY,
 shipment_id uuid NOT NULL REFERENCES shipments(id),
 reason text NOT NULL CHECK(length(reason) BETWEEN 10 AND 1000),
 placed_by uuid NOT NULL REFERENCES users(id),
 placed_at timestamptz NOT NULL DEFAULT now(),
 released_by uuid REFERENCES users(id),
 released_at timestamptz,
 release_reason text
);
CREATE UNIQUE INDEX logistics_legal_holds_active ON logistics_legal_holds(shipment_id) WHERE released_at IS NULL;

-- One row per purge run: who, when, which cutoff, how much.
CREATE TABLE logistics_retention_runs(
 id uuid PRIMARY KEY,
 actor_id uuid NOT NULL REFERENCES users(id),
 shipments_purged integer NOT NULL CHECK(shipments_purged >= 0),
 uploads_purged integer NOT NULL CHECK(uploads_purged >= 0),
 shipment_ids uuid[] NOT NULL DEFAULT '{}',
 terms_override_reason text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER logistics_retention_runs_insert_only BEFORE UPDATE OR DELETE ON logistics_retention_runs FOR EACH ROW EXECUTE FUNCTION logistics_insert_only();
