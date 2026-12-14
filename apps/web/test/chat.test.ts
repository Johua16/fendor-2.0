import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { testDatabase } from './database.ts';
import { migrate } from '../src/lib/server/migrations.ts';
import { catalogue } from '../src/lib/server/catalogue.ts';
import { chat, chatAdmin, maskContacts } from '../src/lib/server/chat.ts';
import { handleIdentity } from '../src/lib/server/http-identity.ts';
import { digest, token } from '../src/lib/server/security.ts';
import { storeSlug } from '../src/lib/store-slug.ts';
import { CUSTOMER_QUICK_REPLIES, VENDOR_QUICK_REPLIES, chatMessageProblem, hasFullPhoneNumber, vendorMessageProblem } from '../src/lib/chat-rules.ts';
import type { Database } from '../src/lib/server/database.ts';

const KEY = 'ab'.repeat(32), ORIGIN = 'http://localhost';
async function account(db: Database, role: string, name = 'Adaeze Okafor', business = 'Mama’s Cakes & Gifts') {
  const id = randomUUID(), secret = token();
  await db.query('INSERT INTO users(id,email,password_hash,full_name,email_verified_at) VALUES($1,$2,$3,$4,now())', [id, `${id}@example.com`, 'fixture-no-login', name]);
  await db.query('INSERT INTO user_roles(user_id,role) VALUES($1,$2)', [id, role]);
  await db.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [digest(secret), id]);
  if (role === 'vendor') await db.query(`INSERT INTO vendor_applications(id,user_id,business_name,business_location,registration_number,status,reviewed_at)
    VALUES($1,$2,$3,'12 Private Close, Wuse','RC-SECRET-1','approved',now())`, [randomUUID(), id, business]);
  return { id, secret };
}
const product = { title: 'Celebration hamper', description: 'A selection of gifts in a presentation box.', category: 'hampers', imagePath: '/media/catalogue/hamper.webp', sku: 'HAMPER-1', priceKobo: 2500000, stockQuantity: 5 };

test('contact details are masked before a message is stored', () => {
  const cases: [string, string][] = [
    ['Call me on 0803 123 4567 please', 'Call me on [number hidden] please'],
    ['+234-803-123-4567', '[number hidden]'],
    ['WhatsApp 08031234567', 'WhatsApp [number hidden]'],
    ['email ada.o@gmail.com', 'email [email hidden]'],
    ['ada (at) gmail (dot) com', '[email hidden]'],
    ['see https://example.com/x or www.shop.ng', 'see [link hidden] or [link hidden]'],
    ['wa.me/2348031234567', '[link hidden]'],
    ['DM me @mamascakes', 'DM me [handle hidden]'],
  ];
  for (const [input, expected] of cases) assert.deepEqual(maskContacts(input), { body: expected, masked: true }, input);
  for (const keep of ['Can you deliver on 2026-12-24?', 'Is ₦25,000 the final price?', 'I need 2 cakes by 5pm', 'Order 3 of the 12 roses']) assert.deepEqual(maskContacts(keep), { body: keep, masked: false }, keep);
});

test('vendors can send prices and quantities but not phone numbers; quick replies pass the rule', () => {
  const blocked = ['Call 08031234567', 'Call me ０８０３', 'call me on 0803 123', 'zero eight zero three one two', 'ZERO-EIGHT-ZERO-THREE', 'oh eight oh three',
    'O VIII O III', 'double zero eight three', 'one two three four five', '₦08031234567', '0803 pieces', '8031234567', '₦803 123 4567', '803-123-4567 pieces',
    '+234 803 123 4567', '０８０３１２３４５６７', 'Price is ₦5,000 call 07012345678'];
  for (const message of blocked) assert.ok(vendorMessageProblem(message), message);
  const allowed = ['Yes, we have it in red and blue.', 'I can deliver it tomorrow morning.', 'One or two of these would look lovely.', 'I DID MIX the colours for you',
    'Sizes S, M and L are available.', 'Thank you so much! See you soon.', 'Oh yes, I love that one too.',
    'It costs 25k', 'Price is ₦5,000', 'Only 2 left', '₦1,000', '3,000 naira', 'It is 4000 naira', 'N5000 each', '30 pieces', '40 pieces', '25 pcs', '100 pieces available',
    'We have 30 pieces at ₦5,000 each', 'The 50cl bottle is ₦1,500 and we have 24 bottles', 'Delivery on 24/12/2026 at 10:30am, ₦3,000', 'Box of 12, ₦18,500',
    'Yes! 2 left in stock', '1 cake serves 20 people', 'We can do 250 pieces for ₦250,000', 'Size 42'];
  for (const message of allowed) assert.equal(vendorMessageProblem(message), null, message);
  for (const message of ['Call 08031234567', '0803 123 4567', '₦0803-123-4567', '2348031234567', '803 123 4567 pcs']) assert.equal(hasFullPhoneNumber(message), true, message);
  for (const message of ['₦250,000 for 100 pieces', 'Delivery on 2026-12-24 at 10:30', '₦5,000 ₦10,000 ₦15,000', '0803 123']) assert.equal(hasFullPhoneNumber(message), false, message);
  for (const message of allowed) assert.equal(vendorMessageProblem(message), null, message);
  for (const reply of VENDOR_QUICK_REPLIES) assert.equal(vendorMessageProblem(reply), null, reply);
  assert.ok(CUSTOMER_QUICK_REPLIES.length >= 4 && VENDOR_QUICK_REPLIES.length >= 4);
});

test('no one can send a phone number, in digits, words or a mix', () => {
  const phones = ['Call me 08031234567', '0803 123 4567', 'my line: 070', 'it is 0 7 0', 'zero seven zero', 'zero seven zero three one two three', 'z e r o seven zero',
    '+234 803', '+2348031234567', 'oh eight oh three one', 'O VIII O III', 'double zero eight three', 'zero 8 zero 3 one', 'eight zero three one two three four',
    'ookan eeji eeta eerin aarun', 'sifiri takwas sifiri', 'zero-eight-zero-three', '080 and then 3123', 'one two three four five', 'zéro sèven zéro'];
  for (const message of phones) {
    assert.equal(chatMessageProblem('customer', message)?.code, 'CONTACT_NOT_ALLOWED', message);
    assert.ok(chatMessageProblem('vendor', message), message);
  }
  const everyday = ['Can you deliver on 2026-12-24?', 'Is ₦25,000 the final price?', 'I need 2 cakes by 5pm', 'Order 3 of the 12 roses', 'for two people please',
    'one or two would be fine', 'I want it for 10:30am', 'Abeg o, is it available?', 'It costs 25k right?', 'I paid N15000 yesterday', 'the 24/12/2026 delivery',
    'oh I see, for my wife', 'I want 100 pieces', 'Is it 20 or 30 cm?', 'I need 4 for my 2 kids', 'Thank you!'];
  for (const message of everyday) assert.equal(chatMessageProblem('customer', message), null, message);
  for (const reply of CUSTOMER_QUICK_REPLIES) assert.equal(chatMessageProblem('customer', reply), null, reply);
});

test('buyers and vendors chat privately; operators see only reported conversations', async () => {
  const db = await testDatabase(); await migrate(db, resolve('../../server/db'));
  try {
    const vendor = await account(db, 'vendor', 'Funke Vendor-Owner'), other = await account(db, 'vendor', 'Other Owner', 'Other Shop');
    const buyer = await account(db, 'customer'), stranger = await account(db, 'customer', 'Stranger Danger'), admin = await account(db, 'admin', 'Ops Person');
    const listing = await catalogue(db).create(vendor.secret, product);
    await catalogue(db).mutate(vendor.secret, listing.id, { version: 0 }, 'submit');
    const slug = storeSlug('Mama’s Cakes & Gifts', vendor.id), service = chat(db, KEY, ORIGIN), ops = chatAdmin(db);

    // Vendors cannot start conversations; buyers must name a real store or live product.
    await assert.rejects(service.start(vendor.secret, { storeSlug: slug, message: 'hi', requestId: randomUUID() }), { code: 'FORBIDDEN' });
    await assert.rejects(service.start(buyer.secret, { storeSlug: 'nobody-abcdef', message: 'hi', requestId: randomUUID() }), { code: 'NOT_FOUND' });
    await assert.rejects(service.start(buyer.secret, { productId: listing.id, storeSlug: storeSlug('Other Shop', other.id), message: 'hi', requestId: randomUUID() }), { code: 'INVALID_INPUT' });

    const first = randomUUID();
    const started = await service.start(buyer.secret, { productId: listing.id, message: 'Hello! Is the hamper available for 24 Dec? Email me on ada.o@gmail.com', requestId: first });
    assert.equal(started.masked, true);
    // Retrying the same request is safe; reusing the key for different text is refused.
    assert.deepEqual(await service.start(buyer.secret, { productId: listing.id, message: 'Hello! Is the hamper available for 24 Dec? Email me on ada.o@gmail.com', requestId: first }), started);
    // Customers cannot send phone numbers either, not even in words; nothing is stored.
    await assert.rejects(service.start(buyer.secret, { productId: listing.id, message: 'My number is 08031234567', requestId: randomUUID() }), { code: 'CONTACT_NOT_ALLOWED' });
    await assert.rejects(service.start(buyer.secret, { productId: listing.id, message: 'Different', requestId: first }), { code: 'IDEMPOTENCY_CONFLICT' });
    // Starting again from the store page continues the same conversation.
    assert.equal((await service.start(buyer.secret, { storeSlug: slug, message: 'Also, do you do gift wrap?', requestId: randomUUID() })).id, started.id);

    const inbox = await service.list(vendor.secret, 'vendor');
    assert.equal(inbox.conversations.length, 1);
    assert.equal(inbox.conversations[0].customer, 'Adaeze');
    assert.equal(inbox.conversations[0].unread, true);
    assert.equal(inbox.conversations[0].awaitingReply, true);
    // The menu badge count matches the inbox: one conversation waiting; the buyer's own message isn't unread for them.
    assert.equal((await service.unread(vendor.secret, 'vendor')).unread, 1);
    assert.equal((await service.unread(buyer.secret, 'customer')).unread, 0);
    assert.equal((await service.unread(other.secret, 'vendor')).unread, 0, 'other stores see nothing');
    assert.deepEqual(inbox.conversations[0].product, { id: listing.id, title: 'Celebration hamper' });
    const vendorView = await service.read(vendor.secret, 'vendor', started.id);
    assert.equal(vendorView.messages[0].body, 'Hello! Is the hamper available for 24 Dec? Email me on [email hidden]');
    assert.equal(vendorView.messages[0].masked, true);
    assert.equal((await service.list(vendor.secret, 'vendor')).conversations[0].unread, false, 'opening marks it read');
    assert.equal((await service.unread(vendor.secret, 'vendor')).unread, 0, 'opening clears the badge');
    assert.equal((await service.list(vendor.secret, 'vendor')).conversations[0].awaitingReply, true, 'read but not yet answered');

    // Vendors cannot send numbers at all, nor phone numbers spelled out.
    const before = (await service.read(vendor.secret, 'vendor', started.id)).messages.length;
    await assert.rejects(service.send(vendor.secret, 'vendor', started.id, { message: 'Call me on 0803 123', requestId: randomUUID() }), { code: 'CONTACT_NOT_ALLOWED' });
    await assert.rejects(service.send(vendor.secret, 'vendor', started.id, { message: 'call zero eight zero three one two', requestId: randomUUID() }), { code: 'CONTACT_NOT_ALLOWED' });
    assert.equal((await service.read(vendor.secret, 'vendor', started.id)).messages.length, before, 'refused vendor messages are not stored');
    await service.send(vendor.secret, 'vendor', started.id, { message: 'Yes it is! Reach me at funke@shop.ng or instagram.com/mamas', requestId: randomUUID() });
    assert.equal((await service.unread(buyer.secret, 'customer')).unread, 1, 'the store\'s reply is unread for the buyer');
    assert.equal((await service.list(vendor.secret, 'vendor')).conversations[0].awaitingReply, false, 'answered');
    const buyerView = await service.read(buyer.secret, 'customer', started.id);
    assert.equal(buyerView.store.name, 'Mama’s Cakes & Gifts');
    assert.equal(buyerView.messages.at(-1)!.body, 'Yes it is! Reach me at [email hidden] or [link hidden]');
    assert.equal(buyerView.messages.at(-1)!.mine, false);
    // Nothing private leaks to either side.
    const serialised = JSON.stringify([buyerView, vendorView, inbox, await service.list(buyer.secret, 'customer')]);
    for (const secret of [buyer.id, vendor.id, '@example.com', 'Okafor', 'Vendor-Owner', 'Private Close', 'RC-SECRET-1', '08031234567']) assert.equal(serialised.includes(secret), false, secret);

    // Both sides get an in-app notification (email text never includes the message).
    const notes = (await db.query<{ user_id: string; message: string }>('SELECT user_id,message FROM notifications ORDER BY created_at')).rows;
    assert.ok(notes.some(n => n.user_id === vendor.id && n.message.includes('Adaeze')));
    assert.ok(notes.some(n => n.user_id === buyer.id && n.message.includes('Mama’s Cakes')));
    assert.equal(notes.some(n => n.message.includes('hamper available')), false);

    // Other users cannot read it; operators cannot read it before a report.
    await assert.rejects(service.read(stranger.secret, 'customer', started.id), { code: 'NOT_FOUND' });
    await assert.rejects(service.read(other.secret, 'vendor', started.id), { code: 'NOT_FOUND' });
    await assert.rejects(ops.read(admin.secret, started.id), { code: 'NOT_FOUND' });

    const report = await service.report(vendor.secret, 'vendor', started.id, { reason: 'Customer keeps asking to pay outside Fendora.' });
    assert.deepEqual(await service.report(vendor.secret, 'vendor', started.id, { reason: 'Again' + '!'.repeat(5) }), report, 'one open report per member');
    assert.equal((await service.read(vendor.secret, 'vendor', started.id)).reported, true);
    const queue = await ops.reports(admin.secret);
    assert.equal(queue.reports.length, 1);
    assert.equal(queue.reports[0].reportedBy, 'vendor');
    const opened = await ops.read(admin.secret, started.id);
    assert.equal(opened.messages.length, 3);
    assert.ok((await db.query("SELECT 1 FROM operation_audit WHERE action='chat_viewed'")).rows.length, 'operator reads are audited');
    await assert.rejects(ops.reports(buyer.secret), { code: 'FORBIDDEN' });

    await assert.rejects(ops.review(admin.secret, report.id, { decision: 'close' }), { code: 'INVALID_INPUT' });
    await ops.review(admin.secret, report.id, { decision: 'close', note: 'Asked for off-platform payment.' });
    await assert.rejects(service.send(buyer.secret, 'customer', started.id, { message: 'hello?', requestId: randomUUID() }), { code: 'CONVERSATION_CLOSED' });
    await assert.rejects(service.start(buyer.secret, { storeSlug: slug, message: 'hello?', requestId: randomUUID() }), { code: 'CONVERSATION_CLOSED' });
    assert.equal((await service.read(buyer.secret, 'customer', started.id)).status, 'closed');
    await assert.rejects(ops.review(admin.secret, report.id, { decision: 'dismiss' }), { code: 'ALREADY_REVIEWED' });
    await ops.review(admin.secret, report.id, { decision: 'reopen', note: 'Warned the customer.' });
    await service.send(buyer.secret, 'customer', started.id, { message: 'Sorry about that.', requestId: randomUUID() });

    // Attempts are audited without the text; the third in a day flags the conversation and alerts admins.
    assert.equal((await db.query("SELECT 1 FROM operation_audit WHERE action='chat_contact_blocked' AND actor_id=$1", [buyer.id])).rows.length, 1);
    await assert.rejects(service.send(buyer.secret, 'customer', started.id, { message: 'zero eight zero three', requestId: randomUUID() }), { code: 'CONTACT_NOT_ALLOWED' });
    assert.equal((await ops.reports(admin.secret)).reports.filter(r => r.automatic).length, 0, 'two attempts are not flagged yet');
    await assert.rejects(service.send(buyer.secret, 'customer', started.id, { message: 'o8o3 one two three', requestId: randomUUID() }), { code: 'CONTACT_NOT_ALLOWED' });
    const flagged = (await ops.reports(admin.secret)).reports.find(r => r.automatic)!;
    assert.equal(flagged.conversationId, started.id);
    assert.equal(flagged.reason, 'The customer tried to share a phone number (3 times in a day).');
    assert.equal((await service.read(buyer.secret, 'customer', started.id)).reported, false, 'the customer is not told they were flagged');
    assert.ok((await ops.read(admin.secret, started.id)).messages.length > 0, 'admins can review a flagged conversation');
    assert.equal(JSON.stringify((await db.query('SELECT note FROM operation_audit').then(r => r.rows))).includes('0803'), false);
    assert.ok((await db.query("SELECT 1 FROM notifications WHERE title='Phone number sharing blocked in chat'")).rows.length > 0);

    // A whole phone number (10+ digits) alerts admins on the first attempt, even from a store with prices around it.
    const alertsBefore = (await db.query("SELECT 1 FROM notifications WHERE title='Phone number sharing blocked in chat'")).rows.length;
    await assert.rejects(service.send(vendor.secret, 'vendor', started.id, { message: '30 pieces at ₦5,000, call 0803-123-4567', requestId: randomUUID() }), { code: 'CONTACT_NOT_ALLOWED' });
    const alerts = (await db.query("SELECT message FROM notifications WHERE title='Phone number sharing blocked in chat'")).rows as { message: string }[];
    assert.ok(alerts.length > alertsBefore, 'a full number alerts admins straight away');
    assert.ok(alerts.some(a => a.message.startsWith('A store tried to share a full phone number in chat')));
    await service.send(vendor.secret, 'vendor', started.id, { message: 'We have 30 pieces at ₦5,000 each, 2 left in red.', requestId: randomUUID() });

    // Suspended stores stop receiving messages.
    await db.query("UPDATE vendor_applications SET status='suspended' WHERE user_id=$1", [vendor.id]);
    await assert.rejects(service.send(buyer.secret, 'customer', started.id, { message: 'hello?', requestId: randomUUID() }), { code: 'STORE_UNAVAILABLE' });
    await db.query("UPDATE vendor_applications SET status='approved' WHERE user_id=$1", [vendor.id]);

    // HTTP routes: same-origin JSON, unknown fields refused.
    const settings = { origin: ORIGIN, outboxKey: KEY, secure: false } as never;
    const post = (path: string, payload: unknown, secret: string) => handleIdentity(new Request(`${ORIGIN}/api/${path}`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', cookie: `fendor_session=${secret}` }, body: JSON.stringify(payload) }), path.split('/'), { db, settings });
    const get = (path: string, secret: string) => handleIdentity(new Request(`${ORIGIN}/api/${path}`, { headers: { cookie: `fendor_session=${secret}` } }), path.split('/'), { db, settings });
    assert.equal((await post(`vendor/chat/${started.id}/messages`, { message: 'Thanks!', requestId: randomUUID() }, vendor.secret)).status, 201);
    assert.equal((await post(`vendor/chat/${started.id}/messages`, { message: 'Only 3 left', requestId: randomUUID() }, vendor.secret)).status, 201);
    assert.equal((await post(`vendor/chat/${started.id}/messages`, { message: 'x', requestId: randomUUID(), customerId: buyer.id }, vendor.secret)).status, 400);
    assert.equal((await post('chat', { storeSlug: storeSlug('Other Shop', other.id), message: 'Hi there', requestId: randomUUID() }, buyer.secret)).status, 201);
    const list = await get('chat', buyer.secret);
    assert.equal(list.status, 200);
    assert.equal((await list.json()).conversations.length, 2);
    assert.equal((await get('admin/chat/reports', admin.secret)).status, 200);
    assert.equal((await get('vendor/chat', buyer.secret)).status, 403);
    const badge = await get('vendor/chat/unread', vendor.secret);
    assert.equal(badge.status, 200);
    assert.equal(typeof (await badge.json() as { unread: number }).unread, 'number');
    assert.equal((await get('vendor/chat/unread', buyer.secret)).status, 403);
    assert.equal((await get('chat/unread', '')).status, 401);
  } finally { await db.close(); }
});
