-- Buyer and vendor chat (founder request 2026-12-02). Add-only: new tables, no changes to existing data.
-- Messages stay inside Fendora. Phone numbers, emails and links are masked before a message is stored,
-- so neither side can move the conversation (or payment) off the platform. Fendora operators can read a
-- conversation only after one of its members reports it.
CREATE TABLE chat_conversations (
 id uuid PRIMARY KEY,
 customer_id uuid NOT NULL REFERENCES users(id),
 vendor_id uuid NOT NULL REFERENCES users(id),
 product_id uuid REFERENCES products(id),
 status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
 closed_reason text NOT NULL DEFAULT '' CHECK (char_length(closed_reason) <= 300),
 customer_read_at timestamptz,
 vendor_read_at timestamptz,
 last_message_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (customer_id <> vendor_id),
 UNIQUE (customer_id, vendor_id)
);
CREATE INDEX chat_conversations_vendor_idx ON chat_conversations(vendor_id, last_message_at DESC);
CREATE INDEX chat_conversations_customer_idx ON chat_conversations(customer_id, last_message_at DESC);
CREATE TABLE chat_messages (
 id uuid PRIMARY KEY,
 conversation_id uuid NOT NULL REFERENCES chat_conversations(id),
 author_id uuid NOT NULL REFERENCES users(id),
 request_id uuid NOT NULL,
 body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
 masked boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (author_id, request_id)
);
CREATE INDEX chat_messages_conversation_idx ON chat_messages(conversation_id, created_at, id);
CREATE INDEX chat_messages_author_idx ON chat_messages(author_id, created_at);
CREATE TABLE chat_reports (
 id uuid PRIMARY KEY,
 conversation_id uuid NOT NULL REFERENCES chat_conversations(id),
 reporter_id uuid NOT NULL REFERENCES users(id),
 reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 1000),
 status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned')),
 review_note text NOT NULL DEFAULT '' CHECK (char_length(review_note) <= 1000),
 reviewed_by uuid REFERENCES users(id),
 reviewed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_reports_status_idx ON chat_reports(status, created_at);
-- One open report per member per conversation.
CREATE UNIQUE INDEX chat_reports_open_idx ON chat_reports(conversation_id, reporter_id) WHERE status = 'open';
