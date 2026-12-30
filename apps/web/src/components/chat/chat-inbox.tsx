'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ChatError, ChatRole, ChatSummary, ChatThread, getChat, listChats, reportChat, sendChat, startChat } from '../../lib/client/chat';
import { storeHref } from '../../lib/store-slug';
import { CUSTOMER_QUICK_REPLIES, VENDOR_QUICK_REPLIES, chatMessageProblem } from '../../lib/chat-rules';
import { announceChatUnread } from '../../lib/client/use-chat-unread';
import { Icon } from '../ui/icon';
import { VerifiedBadge } from '../ui/verified-badge';
import styles from './chat.module.css';

const POLL_MS = 6000;
const when = (value: string) => {
  const date = new Date(value), today = new Date().toDateString() === date.toDateString();
  return date.toLocaleString('en-NG', today ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' });
};
const requestKey = () => window.crypto.randomUUID();
const PRIVACY = 'Chats stay on Fendora. Phone numbers can’t be sent, emails and links are hidden automatically, and Fendora never asks you to pay outside checkout.';

type Draft = { storeSlug: string; productId?: string; storeName: string; productTitle?: string };

/** Private buyer and vendor messaging. Customers start chats from a store or product; vendors reply. */
export function ChatInbox({ role, initialId, storeSlug, productId }: { role: ChatRole; initialId?: string; storeSlug?: string; productId?: string }) {
  const [list, setList] = useState<ChatSummary[] | null>(null);
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [selected, setSelected] = useState<string | null>(initialId ?? null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [notice, setNotice] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const pendingKey = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const refreshList = useCallback(async () => {
    const result = await listChats(role);
    setList(result.conversations);
    // Keeps menu badges and the "messages waiting" bar in step with what this inbox shows.
    announceChatUnread({ role, unread: result.conversations.filter(c => c.unread).length });
    return result.conversations;
  }, [role]);
  const refreshThread = useCallback(async (id: string) => { setThread(await getChat(role, id)); }, [role]);

  // First load: the inbox, plus a new-message draft when a customer arrives from a store or product page.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const conversations = await refreshList();
        if (cancelled) return;
        if (role === 'customer' && storeSlug) {
          const store = await fetch(`/api/stores/${encodeURIComponent(storeSlug)}?limit=1`, { cache: 'no-store' }).then(r => r.ok ? r.json() as Promise<{ store: { name: string; slug: string } }> : null).catch(() => null);
          const product = productId ? await fetch(`/api/products/${encodeURIComponent(productId)}`, { cache: 'no-store' }).then(r => r.ok ? r.json() as Promise<{ product: { title: string } }> : null).catch(() => null) : null;
          if (cancelled) return;
          if (!store) { setNotice('This store is not available right now.'); return; }
          const existing = conversations.find(c => c.store.slug === store.store.slug);
          setDraft({ storeSlug: store.store.slug, productId: product ? productId : undefined, storeName: store.store.name, productTitle: product?.product.title });
          if (existing) setSelected(existing.id);
        } else if (!initialId) {
          // Vendors arriving with unread messages see those first, stacked oldest-waiting last like any inbox.
          const waiting = conversations.filter(c => c.unread);
          if (role === 'vendor' && waiting.length) setFilter('unread');
          const first = role === 'vendor' && waiting.length ? waiting[0] : conversations[0];
          if (first && window.matchMedia('(min-width: 861px)').matches) setSelected(first.id);
        }
      } catch (reason) { if (!cancelled) setError(reason instanceof Error ? reason : new Error('Fendora could not load your messages.')); }
    })();
    return () => { cancelled = true; };
  }, [role, storeSlug, productId, initialId, refreshList]);

  useEffect(() => {
    if (!selected) { setThread(null); return; }
    setReporting(false);
    refreshThread(selected).then(() => refreshList()).catch((reason: unknown) => setNotice(reason instanceof Error ? reason.message : 'Could not open this conversation.'));
  }, [selected, refreshThread, refreshList]);

  // Keep the open conversation fresh while the page is visible.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      void refreshList().catch(() => {});
      if (selected) void refreshThread(selected).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [selected, refreshList, refreshThread]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [thread?.messages.length]);

  async function send(event: FormEvent) {
    event.preventDefault();
    await deliver(text);
  }

  // Quick replies send straight away, like ride-hailing chats. Typed text stays in the box if one is used.
  async function quickReply(reply: string) {
    if (sending) return;
    pendingKey.current = null;
    await deliver(reply, true);
  }

  async function deliver(body: string, quick = false) {
    if (!body.trim() || sending) return;
    const problem = chatMessageProblem(role, body);
    if (problem) { setNotice(problem.message); return; }
    setSending(true); setNotice('');
    pendingKey.current ??= requestKey();
    try {
      // From a store or product page the first message goes through "start", which attaches the product.
      const result = draft && (!selected || thread?.store.slug === draft.storeSlug)
        ? await startChat({ storeSlug: draft.storeSlug, ...(draft.productId ? { productId: draft.productId } : {}), message: body, requestId: pendingKey.current })
        : selected ? await sendChat(role, selected, body, pendingKey.current) : null;
      pendingKey.current = null;
      if (!quick) setText('');
      if (draft) { setDraft(null); window.history.replaceState(null, '', role === 'customer' ? '/messages' : '/vendor/messages'); }
      if (result?.masked) setNotice('We hid contact details in your message. Keep ordering and payment on Fendora so you stay protected.');
      if (result && 'id' in result && draft && !selected) setSelected(result.id);
      else if (selected) await refreshThread(selected);
      await refreshList();
    } catch (reason) {
      if (reason instanceof ChatError && reason.code !== 'REQUEST_FAILED' && reason.status < 500) pendingKey.current = null;
      setNotice(reason instanceof Error ? reason.message : 'Fendora could not send this message.');
    } finally { setSending(false); }
  }

  async function report(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    try { await reportChat(role, selected, reason); setReporting(false); setReason(''); setNotice('Thanks. Fendora will review this conversation.'); await refreshThread(selected); }
    catch (reason) { setNotice(reason instanceof Error ? reason.message : 'Could not send the report.'); }
  }

  if (error) {
    const signedOut = error instanceof ChatError && error.status === 401;
    const next = role === 'customer' ? `/messages${storeSlug ? `?store=${encodeURIComponent(storeSlug)}${productId ? `&product=${encodeURIComponent(productId)}` : ''}` : ''}` : '/vendor/messages';
    return <section className={styles.state} role="alert"><span><Icon name="message-circle" size={28} /></span><h1>{signedOut ? 'Sign in to message stores' : error instanceof ChatError && error.status === 403 ? 'Messages need a verified account' : 'We couldn’t load your messages'}</h1><p>{signedOut ? 'Your conversations are private to your Fendora account.' : error.message}</p>{signedOut ? <Link href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link> : <button type="button" onClick={() => location.reload()}>Try again</button>}</section>;
  }
  if (!list) return <section className={styles.state}><i /><h1>Loading messages</h1></section>;

  const composing = Boolean(draft && !selected);
  const quickReplies = role === 'customer' ? CUSTOMER_QUICK_REPLIES : VENDOR_QUICK_REPLIES;
  const numberProblem = chatMessageProblem(role, text)?.message ?? null;
  const other = (c: { store: { name: string }; customer: string }) => role === 'customer' ? c.store.name : c.customer;
  const showThread = Boolean(selected || composing);
  const unreadCount = list.filter(c => c.unread).length;
  // The conversation being read stays in the Unread view so it doesn't vanish the moment it's opened.
  const shown = filter === 'unread' ? list.filter(c => c.unread || c.id === selected) : list;
  return <div className={styles.inbox} data-open={showThread ? '' : undefined}>
    <aside className={styles.list} aria-label="Conversations">
      <header><h2>{role === 'customer' ? 'Your messages' : 'Customer messages'}</h2><small>{unreadCount} unread</small></header>
      {list.length > 0 && <div className={styles.filters} role="group" aria-label="Show conversations">
        <button type="button" aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>Unread <b>{unreadCount}</b></button>
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All <b>{list.length}</b></button>
      </div>}
      {list.length ? shown.length ? <ul>{shown.map(c => <li key={c.id}><button type="button" className={[c.id === selected ? styles.current : '', c.unread ? styles.unread : ''].filter(Boolean).join(' ')} onClick={() => { setDraft(d => d && d.storeSlug === c.store.slug ? d : null); setSelected(c.id); }}>
        <span className={styles.avatar} aria-hidden="true">{other(c).charAt(0).toUpperCase()}</span>
        <span className={styles.summary}><b>{other(c)}{c.unread && <i aria-label="Unread" />}</b>{c.product && <small>{c.product.title}</small>}<em>{c.preview || 'No messages yet'}</em>{role === 'vendor' && c.awaitingReply && !c.unread && <mark className={styles.needsReply}>Needs a reply</mark>}</span>
        <time>{when(c.lastMessageAt)}</time>
      </button></li>)}</ul> : <p className={styles.empty}>You’re all caught up. No unread messages. <button type="button" className={styles.linkButton} onClick={() => setFilter('all')}>Show all conversations</button></p> : <p className={styles.empty}>{role === 'customer' ? <>No conversations yet. Tap “Ask the vendor” on any product, or “Message store” on a store page, to ask a question.</> : <>No customer messages yet. Customers can message your store from your store and product pages.</>}</p>}
    </aside>
    <section className={styles.thread} aria-live="polite">
      {notice && <button type="button" className={styles.notice} onClick={() => setNotice('')}>{notice}<span aria-hidden="true">×</span></button>}
      {composing && draft ? <>
        <header><button type="button" className={styles.back} onClick={() => setDraft(null)} aria-label="Back to conversations"><Icon name="arrow-left" size={18} /></button><div><small>NEW MESSAGE</small><h2>{draft.storeName}</h2>{draft.productTitle && <p>About: {draft.productTitle}</p>}</div></header>
        <div className={styles.messages}><p className={styles.privacy}><Icon name="shield-check" size={16} /> {PRIVACY}</p></div>
      </> : thread ? <>
        <header>
          <button type="button" className={styles.back} onClick={() => setSelected(null)} aria-label="Back to conversations"><Icon name="arrow-left" size={18} /></button>
          <div><small>{role === 'customer' ? 'VERIFIED STORE' : 'CUSTOMER'}</small><h2>{role === 'customer' ? <><Link href={storeHref(thread.store.slug)}>{thread.store.name}</Link> <VerifiedBadge size="sm" /></> : thread.customer}</h2>{thread.product && <p>About: <Link href={`/product/${thread.product.id}`}>{thread.product.title}</Link></p>}</div>
          {thread.reported ? <em className={styles.reported}>Reported</em> : <button type="button" className={styles.report} onClick={() => setReporting(v => !v)}>Report</button>}
        </header>
        {reporting && <form className={styles.reportForm} onSubmit={report}><label>What went wrong?<textarea required minLength={5} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} placeholder="For example: asked me to pay outside Fendora, abusive language, spam." /></label><div><button type="button" onClick={() => setReporting(false)}>Cancel</button><button>Send report to Fendora</button></div><small>Fendora can read this conversation once you report it.</small></form>}
        <div className={styles.messages}>
          <p className={styles.privacy}><Icon name="shield-check" size={16} /> {PRIVACY}</p>
          {thread.messages.map(m => <article key={m.id} className={m.mine ? styles.mine : styles.theirs}><p>{m.body}</p><footer><time>{when(m.createdAt)}</time>{m.masked && <span>Contact details hidden</span>}</footer></article>)}
          <div ref={bottom} />
        </div>
      </> : <div className={styles.placeholder}><Icon name="message-circle" size={30} /><p>Choose a conversation to read it.</p></div>}
      {(composing || thread) && (thread?.status === 'closed' && !composing ? <p className={styles.closed}>{thread.closedReason ?? 'This conversation is closed.'} Contact <Link href="/support">Fendora support</Link> if you need help.</p> :
        <div className={styles.compose}>
        <div className={styles.quickReplies} role="group" aria-label="Quick replies">{quickReplies.map(reply => <button type="button" key={reply} disabled={sending} onClick={() => void quickReply(reply)}>{reply}</button>)}</div>
        <p className={numberProblem ? styles.ruleWarning : styles.rule} role={numberProblem ? 'alert' : undefined}><Icon name="shield-check" size={14} /> {numberProblem ?? (role === 'vendor' ? 'Prices and quantities are fine (₦5,000, 30 pieces). Phone numbers can’t be sent, in digits or in words.' : 'Phone numbers can’t be shared here, in digits or in words.')}</p>
        <form className={styles.composer} onSubmit={send}>
          <label className={styles.srOnly} htmlFor="chat-message">Message</label>
          <textarea id="chat-message" required maxLength={2000} rows={2} value={text} onChange={e => { setText(e.target.value); pendingKey.current = null; }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} placeholder={role === 'customer' ? 'Type your own message, or tap a quick reply' : 'Write a reply in words…'} />
          <button disabled={sending || !text.trim() || Boolean(numberProblem)}>{sending ? 'Sending…' : 'Send'}</button>
        </form>
        </div>)}
    </section>
  </div>;
}
