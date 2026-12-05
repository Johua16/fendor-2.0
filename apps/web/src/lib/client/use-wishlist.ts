'use client';

import { useCallback, useEffect, useState } from 'react';
import { readSaved, subscribeToSaved, toggleSavedItem, writeSaved, type SavedItem } from './saved';
import { addToWishlist, cancelRestockAlert, getWishlist, removeFromWishlist, requestRestockAlert, uploadDeviceSaved, WishlistApiError, type WishlistEntry } from './wishlist';

type State = { mode: 'loading' | 'device' | 'account'; entries: WishlistEntry[]; device: SavedItem[]; alerts: string[] };

/**
 * One wishlist for every page. Signed-in customers use their account list (synced across devices,
 * with back-in-stock alerts); everyone else keeps the device list.
 */
export function useWishlist() {
  const [state, setState] = useState<State>({ mode: 'loading', entries: [], device: [], alerts: [] });
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const local = readSaved();
      // Probe the account first so a signed-out visitor never triggers writes.
      let remote = await getWishlist();
      if (local.length) {
        const done = await uploadDeviceSaved(local);
        writeSaved(readSaved().filter((item) => !done.includes(item.id)));
        remote = await getWishlist();
      }
      setState({ mode: 'account', entries: remote.items, device: [], alerts: remote.restockAlerts });
    } catch (failure) {
      if (failure instanceof WishlistApiError && [401, 403].includes(failure.status)) setState({ mode: 'device', entries: [], device: readSaved(), alerts: [] });
      else { setState((current) => ({ ...current, mode: current.mode === 'loading' ? 'device' : current.mode, device: readSaved() })); setError(failure instanceof Error ? failure.message : 'Fendora could not load your wishlist.'); }
    }
  }, []);

  useEffect(() => {
    void refresh();
    return subscribeToSaved(() => setState((current) => current.mode === 'device' ? { ...current, device: readSaved() } : current));
  }, [refresh]);

  const isSaved = (productId?: string) => !!productId && (state.mode === 'account' ? state.entries.some((entry) => entry.productId === productId) : state.device.some((item) => item.productId === productId));
  const hasAlert = (productId?: string) => !!productId && state.alerts.includes(productId);

  /** Saves or removes a product. Returns the new saved state. */
  async function toggle(item: SavedItem & { productId: string }): Promise<boolean> {
    setError('');
    if (state.mode !== 'account') return toggleSavedItem(item).saved;
    const saved = isSaved(item.productId);
    if (saved) await removeFromWishlist(item.productId); else await addToWishlist(item.productId);
    await refresh();
    return !saved;
  }

  /** Removes a product from whichever list is active. */
  async function remove(productId: string) {
    setError('');
    if (state.mode === 'account') { await removeFromWishlist(productId); await refresh(); return; }
    writeSaved(readSaved().filter((item) => (item.productId ?? '') !== productId));
  }

  /** Turns a back-in-stock alert on or off. Signed-out visitors are sent to sign in first. */
  async function toggleAlert(productId: string): Promise<boolean | 'sign-in'> {
    setError('');
    if (state.mode !== 'account') return 'sign-in';
    const on = hasAlert(productId);
    if (on) await cancelRestockAlert(productId); else await requestRestockAlert(productId);
    setState((current) => ({ ...current, alerts: on ? current.alerts.filter((id) => id !== productId) : [...current.alerts, productId] }));
    return !on;
  }

  const count = state.mode === 'account' ? state.entries.length : state.device.length;
  return { ...state, ready: state.mode !== 'loading', count, error, isSaved, hasAlert, toggle, remove, toggleAlert, refresh };
}
