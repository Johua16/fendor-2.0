'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChatRole, unreadChats } from './chat';
import { useLiveRefresh } from './live';

// Unread chat count for menu badges and the "messages waiting" bar.
// No polling of its own: the shared live check (/api/live) already notices new chat
// messages, and the inbox announces its own count whenever it refreshes, so opening a
// conversation clears the badge at once.
export const CHAT_UNREAD_EVENT = 'fendora:chat-unread';
export type ChatUnreadDetail = { role: ChatRole; unread: number };

export function announceChatUnread(detail: ChatUnreadDetail) {
  window.dispatchEvent(new CustomEvent<ChatUnreadDetail>(CHAT_UNREAD_EVENT, { detail }));
}

export function useChatUnread(role: ChatRole) {
  const [unread, setUnread] = useState(0);
  const refresh = useCallback(async () => {
    try { setUnread((await unreadChats(role)).unread); } catch { /* keep the last count; the badge is a hint, not a source of truth */ }
  }, [role]);
  useEffect(() => { void refresh(); }, [refresh]);
  useLiveRefresh(refresh);
  useEffect(() => {
    const onCount = (event: Event) => { const detail = (event as CustomEvent<ChatUnreadDetail>).detail; if (detail?.role === role) setUnread(detail.unread); };
    const onShow = () => { if (!document.hidden) void refresh(); };
    window.addEventListener(CHAT_UNREAD_EVENT, onCount);
    document.addEventListener('visibilitychange', onShow);
    return () => { window.removeEventListener(CHAT_UNREAD_EVENT, onCount); document.removeEventListener('visibilitychange', onShow); };
  }, [role, refresh]);
  return unread;
}
