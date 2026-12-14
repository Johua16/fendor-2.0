'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChatReport, ChatThread, getReportedChat, listChatReports, reviewChatReport } from '../../lib/client/chat';
import styles from './chat.module.css';

const when = (value: string) => new Date(value).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
const statusLabel = { open: 'Needs review', dismissed: 'Dismissed', actioned: 'Closed by Fendora' } as const;

/** Fendora operators review reported buyer and vendor conversations. Unreported chats stay private. */
export function AdminChatReports() {
  const [reports, setReports] = useState<ChatReport[] | null>(null);
  const [selected, setSelected] = useState<ChatReport | null>(null);
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(() => listChatReports().then(r => { setReports(r.reports); return r.reports; }), []);
  useEffect(() => { load().catch(e => setNotice(e instanceof Error ? e.message : 'Could not load reports.')); }, [load]);
  useEffect(() => {
    if (!selected) { setThread(null); return; }
    getReportedChat(selected.conversationId).then(setThread).catch(e => setNotice(e instanceof Error ? e.message : 'Could not open this conversation.'));
  }, [selected]);

  async function act(decision: 'dismiss' | 'close' | 'reopen') {
    if (!selected) return;
    setNotice('');
    try {
      await reviewChatReport(selected.id, decision, note);
      setNote('');
      const next = await load();
      setSelected(next.find(r => r.id === selected.id) ?? null);
      setNotice(decision === 'close' ? 'Conversation closed. Neither side can send new messages.' : decision === 'reopen' ? 'Conversation reopened.' : 'Report dismissed.');
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not update this report.'); }
  }

  return <>
    <div style={{ marginBottom: 20 }}><small style={{ fontWeight: 800, letterSpacing: '.06em' }}>BUYER AND VENDOR CHAT</small><h1 style={{ margin: '4px 0' }}>Reported conversations</h1><p style={{ margin: 0 }}>Chats are private. A conversation appears here only after the customer or vendor reports it, or after someone tries to share a phone number three times in a day, and every time you open one it is recorded in the audit log.</p></div>
    {notice && <p role="status" className={styles.privacy}>{notice}</p>}
    {!reports ? <p>Loading reports…</p> : !reports.length ? <p className={styles.empty}>No conversations have been reported.</p> : <div className={styles.adminGrid}>
      <div className={styles.reports}>{reports.map(r => <button type="button" key={r.id} className={selected?.id === r.id ? styles.current : ''} onClick={() => setSelected(r)}>
        <em data-status={r.status}>{statusLabel[r.status]}</em>
        <b>{r.customer} ↔ {r.store.name}</b>
        <p>{r.automatic ? <>Flagged by Fendora: {r.reason}</> : <>Reported by the {r.reportedBy}: “{r.reason}”</>}</p>
        <small>{when(r.createdAt)}{r.conversationStatus === 'closed' ? ' · conversation closed' : ''}</small>
      </button>)}</div>
      {selected && thread ? <section className={styles.review}>
        <header><h2>{thread.customer} (customer) and {thread.store.name} (store)</h2>{thread.product && <p>About: {thread.product.title}</p>}<p>{selected.automatic ? <>Flagged by Fendora: {selected.reason}</> : <>Reported by the {selected.reportedBy}: “{selected.reason}”</>}</p>{selected.reviewNote && <p>Review note: {selected.reviewNote}</p>}</header>
        <div className={styles.messages}>{thread.messages.map(m => <article key={m.id} className={m.from === 'customer' ? styles.customerMsg : styles.vendorMsg}><b>{m.from === 'customer' ? thread.customer.toUpperCase() : thread.store.name.toUpperCase()}</b><p>{m.body}</p><footer><time>{when(m.createdAt)}</time>{m.masked && <span>Contact details hidden</span>}</footer></article>)}</div>
        <div className={styles.actions}>
          <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={1000} placeholder="Review note (required to close a conversation)" aria-label="Review note" />
          <div>
            {selected.status === 'open' && <><button type="button" onClick={() => act('dismiss')}>Dismiss report</button><button type="button" className={styles.danger} onClick={() => act('close')}>Close conversation</button></>}
            {thread.status === 'closed' && <button type="button" onClick={() => act('reopen')}>Reopen conversation</button>}
          </div>
        </div>
      </section> : <p className={styles.empty}>Choose a report to read the conversation.</p>}
    </div>}
  </>;
}
