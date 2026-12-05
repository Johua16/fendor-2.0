-- Opt-in SMS/WhatsApp order tracking updates (add-only).
-- Phone numbers are sealed with OUTBOX_KEY like other private contact details.
CREATE TABLE order_update_preferences(
 user_id uuid PRIMARY KEY REFERENCES users(id),
 channel text NOT NULL CHECK(channel IN ('sms','whatsapp')),
 private_phone text NOT NULL,
 enabled boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE order_message_outbox(
 id uuid PRIMARY KEY,
 event_id uuid NOT NULL UNIQUE REFERENCES order_events(id),
 user_id uuid NOT NULL REFERENCES users(id),
 channel text NOT NULL CHECK(channel IN ('sms','whatsapp')),
 payload text NOT NULL,
 attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz,
 provider text,
 provider_message_id text,
 last_error_code text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_message_outbox_pending_idx ON order_message_outbox(next_attempt_at) WHERE sent_at IS NULL;
