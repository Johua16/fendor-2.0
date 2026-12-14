import { randomUUID } from 'node:crypto';
import type { Database, Sql } from './database.ts';
import { fail, text } from './identity.ts';
import { actor, uuid, publicGate } from './catalogue.ts';
import { audit } from './operations-common.ts';
import { notify, notifyAdmins } from './notifications.ts';
import { storeSlug, storeSlugPrefix } from '../store-slug.ts';
import { chatMessageProblem, hasFullPhoneNumber } from '../chat-rules.ts';

// Buyer and vendor chat (founder request 2026-12-02).
// - Customers start a conversation from a store or product page; vendors can only reply.
// - Neither side sees the other's email, phone, address or user id: vendors see the buyer's first name,
//   buyers see the store's business name.
// - Phone numbers, emails, links and social handles are masked before a message is stored, so ordering
//   and payment stay inside Fendora.
// - No phone numbers in any form, from either side (founder requests 2026-12-14): digits, words, a mix, spaced
//   letters, Roman numerals or Nigerian-language number words are refused and never stored. Both sides may
//   send prices and quantities. Each attempt is recorded in the operations audit (without the text); on the
//   third attempt in a day, or at once for a whole number of 10+ digits, Fendora admins are alerted and the
//   conversation is flagged for review.
// - Fendora operators can open a conversation only once a member has reported it; each read is audited.

export type ChatRole = 'customer' | 'vendor';
const MESSAGE_MAX = 2000;
const MESSAGES_PER_10_MIN = 30;
const NEW_CONVERSATIONS_PER_DAY = 20;
const approvedVendor = `a.status='approved' AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=a.user_id AND r.role='vendor')`;

const patterns: [RegExp, string][] = [
  [/[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[a-z0-9-]+(?:\s*(?:\.|\(dot\)|\[dot\])\s*[a-z0-9-]+)+/gi, '[email hidden]'],
  [/\b(?:https?:\/\/|www\.)\S+/gi, '[link hidden]'],
  [/\b(?:wa\.me|t\.me|chat\.whatsapp\.com|instagram\.com|facebook\.com|fb\.me|tiktok\.com|x\.com|twitter\.com|snapchat\.com)\/?\S*/gi, '[link hidden]'],
  [/(^|[\s(])@[a-z0-9_.]{3,30}/gi, '$1[handle hidden]'],
];
/** Masks contact details so conversations cannot move off Fendora. */
export function maskContacts(input: string): { body: string; masked: boolean } {
  let body = input;
  for (const [pattern, replacement] of patterns) body = body.replace(pattern, replacement);
  // Seven or more digits in a row (allowing spaces, dashes, dots, brackets) reads as a phone number.
  // Calendar dates such as 2026-12-24 are left alone.
  body = body.replace(/\+?\d(?:[\s\-().]{0,3}\d){6,}/g, match => /^\d{4}-\d{2}-\d{2}$/.test(match) ? match : '[number hidden]');
  return { body, masked: body !== input };
}
function message(value: unknown) {
  const raw = text(value, 'message', 1, MESSAGE_MAX).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  if (!raw.trim()) fail(400, 'INVALID_INPUT', 'Check message.');
  return maskContacts(raw);
}
const AUTO_FLAG = 'Fendora auto-flag:';
const FLAG_AFTER = 3;
const firstName = (full: string) => full.trim().split(/\s+/)[0]?.slice(0, 40) || 'Customer';

type Conversation = { id: string; customer_id: string; vendor_id: string; product_id: string | null; status: 'open' | 'closed'; closed_reason: string;
  customer_read_at: Date | null; vendor_read_at: Date | null; last_message_at: Date; created_at: Date };

async function vendorFromSlug(tx: Sql, slug: string) {
  const prefix = storeSlugPrefix(slug);
  if (!prefix) fail(404, 'NOT_FOUND', 'Store not found.');
  const rows = (await tx.query<{ user_id: string; business_name: string }>(`SELECT a.user_id,a.business_name FROM vendor_applications a
    WHERE ${approvedVendor} AND left(replace(a.user_id::text,'-',''),6)=$1`, [prefix])).rows;
  const vendor = rows.length === 1 ? rows[0] : rows.find(r => storeSlug(r.business_name, r.user_id) === slug);
  if (!vendor) fail(404, 'NOT_FOUND', 'Store not found.');
  return vendor.user_id;
}
async function vendorOpen(tx: Sql, vendorId: string) {
  return (await tx.query(`SELECT 1 FROM vendor_applications a WHERE a.user_id=$1 AND ${approvedVendor}`, [vendorId])).rows.length > 0;
}
async function rateLimit(tx: Sql, by: string) {
  const recent = (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM chat_messages WHERE author_id=$1 AND created_at>now()-interval '10 minutes'", [by])).rows[0].n;
  if (recent >= MESSAGES_PER_10_MIN) fail(429, 'RATE_LIMITED', 'You are sending messages too quickly. Wait a few minutes and try again.');
}
async function load(tx: Sql, id: string, by: string, role: ChatRole, lock = false) {
  const row = (await tx.query<Conversation>(`SELECT * FROM chat_conversations WHERE id=$1${lock ? ' FOR UPDATE' : ''}`, [uuid(id)])).rows[0];
  if (!row || (role === 'customer' ? row.customer_id : row.vendor_id) !== by) fail(404, 'NOT_FOUND', 'Conversation not found.');
  return row;
}
async function names(tx: Sql, row: Pick<Conversation, 'customer_id' | 'vendor_id' | 'product_id'>) {
  const store = (await tx.query<{ business_name: string }>('SELECT business_name FROM vendor_applications WHERE user_id=$1', [row.vendor_id])).rows[0]?.business_name ?? 'Fendora vendor';
  const customer = firstName((await tx.query<{ full_name: string }>('SELECT full_name FROM users WHERE id=$1', [row.customer_id])).rows[0]?.full_name ?? '');
  const product = row.product_id ? (await tx.query<{ id: string; title: string }>('SELECT id,title FROM products WHERE id=$1', [row.product_id])).rows[0] ?? null : null;
  return { store: { name: store, slug: storeSlug(store, row.vendor_id) }, customer, product };
}
async function insertMessage(tx: Sql, row: Conversation, by: string, role: ChatRole, requestId: string, content: { body: string; masked: boolean }, key: string, origin: string) {
  const previous = (await tx.query<{ id: string; conversation_id: string; body: string }>('SELECT id,conversation_id,body FROM chat_messages WHERE author_id=$1 AND request_id=$2', [by, requestId])).rows[0];
  if (previous) {
    if (previous.conversation_id !== row.id || previous.body !== content.body) fail(409, 'IDEMPOTENCY_CONFLICT', 'Request key already used.');
    return previous.id;
  }
  if (row.status === 'closed') fail(409, 'CONVERSATION_CLOSED', 'This conversation has been closed by Fendora.');
  if (!(await vendorOpen(tx, row.vendor_id))) fail(409, 'STORE_UNAVAILABLE', 'This store is not taking messages right now.');
  await rateLimit(tx, by);
  const id = randomUUID();
  await tx.query('INSERT INTO chat_messages(id,conversation_id,author_id,request_id,body,masked) VALUES($1,$2,$3,$4,$5,$6)', [id, row.id, by, requestId, content.body, content.masked]);
  await tx.query(`UPDATE chat_conversations SET last_message_at=now(),${role === 'customer' ? 'customer_read_at' : 'vendor_read_at'}=now() WHERE id=$1`, [row.id]);
  // At most one email per conversation per hour; the email never carries the message text.
  const label = await names(tx, row);
  const bucket = Math.floor(Date.now() / 3600000);
  if (role === 'customer') await notify(tx, row.vendor_id, `chat:${row.id}:${bucket}`, 'New customer message', `${label.customer} sent your store a message on Fendora. Open Messages to reply.`, key, origin, true, `/vendor/messages?c=${row.id}`);
  else await notify(tx, row.customer_id, `chat:${row.id}:${bucket}`, 'New message from a store', `${label.store.name} replied to your message on Fendora.`, key, origin, true, `/messages?c=${row.id}`);
  return id;
}

export function chat(db: Database, key: string, origin: string) {
  /** Refuses a message that breaks the chat rules; phone-number attempts are recorded and flagged first. */
  async function guard(secret: string | undefined, role: ChatRole, conversationId: string | null, body: string) {
    const problem = chatMessageProblem(role, body);
    if (!problem) return;
    if (problem.code === 'CONTACT_NOT_ALLOWED') {
      const fullNumber = hasFullPhoneNumber(body);
      await db.transaction(async tx => {
        const by = await actor(tx, secret, role);
        const row = conversationId ? await load(tx, conversationId, by, role) : null;
        await audit(tx, by, row?.id ?? by, 'chat_contact_blocked', `${role === 'customer' ? 'Customer' : 'Store'} tried to send a phone number${row ? '' : ' while starting a chat'}`);
        const attempts = (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM operation_audit WHERE actor_id=$1 AND action='chat_contact_blocked' AND created_at>now()-interval '1 day'", [by])).rows[0].n;
        // A whole phone number (10+ digits) is flagged at once (founder, 2026-12-14); partial attempts on the third try.
        if (attempts < FLAG_AFTER && !fullNumber) return;
        const day = new Date().toISOString().slice(0, 10);
        const times = attempts === 1 ? 'once' : `${attempts} times`, what = fullNumber ? 'a full phone number' : 'a phone number';
        if (row && !(await tx.query("SELECT 1 FROM chat_reports WHERE conversation_id=$1 AND reporter_id=$2 AND status='open'", [row.id, by])).rows.length) {
          await tx.query('INSERT INTO chat_reports(id,conversation_id,reporter_id,reason) VALUES($1,$2,$3,$4)', [randomUUID(), row.id, by,
            `${AUTO_FLAG} the ${role === 'customer' ? 'customer' : 'store'} tried to share ${what}${attempts > 1 ? ` (${times} in a day)` : ''}.`]);
        }
        await notifyAdmins(tx, `chat-contact:${by}:${day}`, 'Phone number sharing blocked in chat',
          `A ${role === 'customer' ? 'customer' : 'store'} tried to share ${what} in chat (${times} today). Review it in Fendora admin.`, key, origin, '/admin/messages');
      });
    }
    fail(400, problem.code, problem.message);
  }
  return {
    async list(secret: string | undefined, role: ChatRole) {
      return db.transaction(async tx => {
        const by = await actor(tx, secret, role);
        const mine = role === 'customer' ? 'customer_id' : 'vendor_id', readAt = role === 'customer' ? 'customer_read_at' : 'vendor_read_at';
        const rows = (await tx.query<Conversation & { preview: string | null; last_author: string | null }>(`SELECT c.*,
          (SELECT m.body FROM chat_messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS preview,
          (SELECT m.author_id FROM chat_messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS last_author
          FROM chat_conversations c WHERE c.${mine}=$1 ORDER BY c.last_message_at DESC,c.id LIMIT 100`, [by])).rows;
        const conversations = [];
        for (const row of rows) {
          const label = await names(tx, row);
          conversations.push({
            id: row.id, status: row.status, store: label.store, customer: label.customer, product: label.product,
            preview: (row.preview ?? '').slice(0, 140), lastMessageAt: new Date(row.last_message_at).toISOString(),
            unread: row.last_author !== null && row.last_author !== by && (!row[readAt] || new Date(row[readAt]!).getTime() < new Date(row.last_message_at).getTime()),
            awaitingReply: row.last_author !== null && row.last_author !== by,
          });
        }
        return { conversations };
      });
    },
    /** How many conversations are waiting for this member to read them: one cheap count for the menu badge. */
    async unread(secret: string | undefined, role: ChatRole) {
      const by = await actor(db, secret, role);
      const mine = role === 'customer' ? 'customer_id' : 'vendor_id', readAt = role === 'customer' ? 'customer_read_at' : 'vendor_read_at';
      // Same rule as list(): the newest message is from the other side and arrived after this member last opened the chat.
      const row = (await db.query<{ n: number; latest: Date | null }>(`SELECT count(*)::int AS n,max(c.last_message_at) AS latest FROM chat_conversations c
        WHERE c.${mine}=$1 AND (c.${readAt} IS NULL OR c.${readAt}<c.last_message_at)
        AND (SELECT m.author_id FROM chat_messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1)<>$1`, [by])).rows[0];
      return { unread: row?.n ?? 0, latestAt: row?.latest ? new Date(row.latest).toISOString() : null };
    },
    async read(secret: string | undefined, role: ChatRole, id: string) {
      return db.transaction(async tx => {
        const by = await actor(tx, secret, role);
        const row = await load(tx, id, by, role);
        await tx.query(`UPDATE chat_conversations SET ${role === 'customer' ? 'customer_read_at' : 'vendor_read_at'}=now() WHERE id=$1`, [row.id]);
        const label = await names(tx, row);
        const messages = (await tx.query<{ id: string; author_id: string; body: string; masked: boolean; created_at: Date }>(`SELECT * FROM (SELECT id,author_id,body,masked,created_at
          FROM chat_messages WHERE conversation_id=$1 ORDER BY created_at DESC,id DESC LIMIT 200) m ORDER BY created_at,id`, [row.id])).rows;
        const reported = (await tx.query("SELECT 1 FROM chat_reports WHERE conversation_id=$1 AND reporter_id=$2 AND status='open' AND reason NOT LIKE $3", [row.id, by, `${AUTO_FLAG}%`])).rows.length > 0;
        return {
          id: row.id, status: row.status, closedReason: row.closed_reason || null, store: label.store, customer: label.customer, product: label.product, reported,
          messages: messages.map(m => ({ id: m.id, mine: m.author_id === by, from: m.author_id === row.customer_id ? 'customer' : 'vendor', body: m.body, masked: m.masked, createdAt: new Date(m.created_at).toISOString() })),
        };
      });
    },
    async start(secret: string | undefined, input: Record<string, unknown>) {
      const requestId = uuid(input.requestId), content = message(input.message);
      await guard(secret, 'customer', null, String(input.message));
      const productId = input.productId === undefined || input.productId === null ? null : uuid(input.productId);
      const slug = input.storeSlug === undefined || input.storeSlug === null ? null : text(input.storeSlug, 'store', 3, 80);
      if (!productId && !slug) fail(400, 'INVALID_INPUT', 'Choose a store or product to message.');
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'customer');
        await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [by]);
        let vendorId: string;
        if (productId) {
          const product = (await tx.query<{ vendor_user_id: string }>(`SELECT p.vendor_user_id FROM products p WHERE p.id=$1 AND ${publicGate}`, [productId])).rows[0];
          if (!product) fail(404, 'NOT_FOUND', 'Product not found.');
          vendorId = product.vendor_user_id;
          if (slug && (await vendorFromSlug(tx, slug)) !== vendorId) fail(400, 'INVALID_INPUT', 'This product belongs to another store.');
        } else vendorId = await vendorFromSlug(tx, slug!);
        if (vendorId === by) fail(400, 'INVALID_INPUT', 'You cannot message your own store.');
        let row = (await tx.query<Conversation>('SELECT * FROM chat_conversations WHERE customer_id=$1 AND vendor_id=$2 FOR UPDATE', [by, vendorId])).rows[0];
        if (!row) {
          const started = (await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM chat_conversations WHERE customer_id=$1 AND created_at>now()-interval '1 day'", [by])).rows[0].n;
          if (started >= NEW_CONVERSATIONS_PER_DAY) fail(429, 'RATE_LIMITED', 'You have started many conversations today. Try again tomorrow or contact Fendora support.');
          row = (await tx.query<Conversation>('INSERT INTO chat_conversations(id,customer_id,vendor_id,product_id) VALUES($1,$2,$3,$4) RETURNING *', [randomUUID(), by, vendorId, productId])).rows[0];
        } else if (productId && row.product_id !== productId && row.status === 'open') {
          row = (await tx.query<Conversation>('UPDATE chat_conversations SET product_id=$2 WHERE id=$1 RETURNING *', [row.id, productId])).rows[0];
        }
        await insertMessage(tx, row, by, 'customer', requestId, content, key, origin);
        return { id: row.id, masked: content.masked };
      });
    },
    async send(secret: string | undefined, role: ChatRole, id: string, input: Record<string, unknown>) {
      const requestId = uuid(input.requestId), content = message(input.message);
      await guard(secret, role, id, String(input.message));
      return db.transaction(async tx => {
        const by = await actor(tx, secret, role);
        const row = await load(tx, id, by, role, true);
        const messageId = await insertMessage(tx, row, by, role, requestId, content, key, origin);
        return { id: messageId, masked: content.masked };
      });
    },
    async report(secret: string | undefined, role: ChatRole, id: string, input: Record<string, unknown>) {
      const reason = text(input.reason, 'reason', 5, 1000);
      return db.transaction(async tx => {
        const by = await actor(tx, secret, role);
        const row = await load(tx, id, by, role, true);
        const open = (await tx.query<{ id: string }>("SELECT id FROM chat_reports WHERE conversation_id=$1 AND reporter_id=$2 AND status='open'", [row.id, by])).rows[0];
        if (open) return { id: open.id, status: 'open' as const };
        const reportId = randomUUID();
        await tx.query('INSERT INTO chat_reports(id,conversation_id,reporter_id,reason) VALUES($1,$2,$3,$4)', [reportId, row.id, by, reason]);
        await audit(tx, by, row.id, 'chat_reported', `Reported by ${role}`);
        await notifyAdmins(tx, `chat-report:${reportId}`, 'Conversation reported', `A ${role} reported a conversation. Review it in Fendora admin.`, key, origin, '/admin/messages');
        return { id: reportId, status: 'open' as const };
      });
    },
  };
}

// Fendora operators: reported conversations only.
export function chatAdmin(db: Database) {
  return {
    async reports(secret: string | undefined) {
      return db.transaction(async tx => {
        await actor(tx, secret, 'admin');
        const rows = (await tx.query<{ id: string; conversation_id: string; reporter_id: string; reason: string; status: string; review_note: string; created_at: Date; reviewed_at: Date | null;
          customer_id: string; vendor_id: string; product_id: string | null; conversation_status: string }>(`SELECT r.id,r.conversation_id,r.reporter_id,r.reason,r.status,r.review_note,r.created_at,r.reviewed_at,
          c.customer_id,c.vendor_id,c.product_id,c.status AS conversation_status FROM chat_reports r JOIN chat_conversations c ON c.id=r.conversation_id
          ORDER BY (r.status='open') DESC,r.created_at DESC LIMIT 100`)).rows;
        const reports = [];
        for (const r of rows) {
          const label = await names(tx, r);
          const automatic = r.reason.startsWith(AUTO_FLAG);
          reports.push({ id: r.id, conversationId: r.conversation_id, reportedBy: r.reporter_id === r.customer_id ? 'customer' : 'vendor', automatic, reason: automatic ? r.reason.slice(AUTO_FLAG.length).trim().replace(/^./, c => c.toUpperCase()) : r.reason, status: r.status,
            reviewNote: r.review_note || null, createdAt: new Date(r.created_at).toISOString(), reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
            conversationStatus: r.conversation_status, store: label.store, customer: label.customer, product: label.product });
        }
        return { reports };
      });
    },
    async read(secret: string | undefined, id: string) {
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'admin');
        const row = (await tx.query<Conversation>('SELECT * FROM chat_conversations WHERE id=$1', [uuid(id)])).rows[0];
        // Private by default: only reported conversations are visible to operators.
        if (!row || !(await tx.query('SELECT 1 FROM chat_reports WHERE conversation_id=$1', [row.id])).rows.length) fail(404, 'NOT_FOUND', 'Reported conversation not found.');
        if (by === row.customer_id || by === row.vendor_id) fail(403, 'SELF_REVIEW', 'Another operator must review this conversation.');
        await audit(tx, by, row.id, 'chat_viewed', 'Operator opened a reported conversation');
        const label = await names(tx, row);
        const messages = (await tx.query<{ id: string; author_id: string; body: string; masked: boolean; created_at: Date }>('SELECT id,author_id,body,masked,created_at FROM chat_messages WHERE conversation_id=$1 ORDER BY created_at,id LIMIT 500', [row.id])).rows;
        return { id: row.id, status: row.status, closedReason: row.closed_reason || null, store: label.store, customer: label.customer, product: label.product,
          messages: messages.map(m => ({ id: m.id, from: m.author_id === row.customer_id ? 'customer' : 'vendor', body: m.body, masked: m.masked, createdAt: new Date(m.created_at).toISOString() })) };
      });
    },
    async review(secret: string | undefined, reportId: string, input: Record<string, unknown>) {
      const decision = input.decision === 'dismiss' || input.decision === 'close' || input.decision === 'reopen' ? input.decision : fail(400, 'INVALID_INPUT', 'Choose dismiss, close or reopen.');
      const note = input.note === undefined ? '' : text(input.note, 'note', 0, 1000);
      if (decision === 'close' && note.length < 5) fail(400, 'INVALID_INPUT', 'Add a short note explaining why the conversation is closed.');
      return db.transaction(async tx => {
        const by = await actor(tx, secret, 'admin');
        const report = (await tx.query<{ id: string; conversation_id: string; status: string }>('SELECT id,conversation_id,status FROM chat_reports WHERE id=$1 FOR UPDATE', [uuid(reportId)])).rows[0];
        if (!report) fail(404, 'NOT_FOUND', 'Report not found.');
        const row = (await tx.query<Conversation>('SELECT * FROM chat_conversations WHERE id=$1 FOR UPDATE', [report.conversation_id])).rows[0];
        if (by === row.customer_id || by === row.vendor_id) fail(403, 'SELF_REVIEW', 'Another operator must review this conversation.');
        if (decision === 'reopen') {
          await tx.query("UPDATE chat_conversations SET status='open',closed_reason='' WHERE id=$1", [row.id]);
        } else {
          if (report.status !== 'open') fail(409, 'ALREADY_REVIEWED', 'This report has already been reviewed.');
          if (decision === 'close') await tx.query("UPDATE chat_conversations SET status='closed',closed_reason=$2 WHERE id=$1", [row.id, 'Closed by Fendora after a report.']);
          await tx.query("UPDATE chat_reports SET status=$2,review_note=$3,reviewed_by=$4,reviewed_at=now() WHERE conversation_id=$1 AND status='open'", [row.id, decision === 'close' ? 'actioned' : 'dismissed', note, by]);
        }
        await audit(tx, by, row.id, `chat_${decision}`, note || decision);
        return { id: report.id, decision, conversationStatus: decision === 'close' ? 'closed' : decision === 'reopen' ? 'open' : row.status };
      });
    },
  };
}
