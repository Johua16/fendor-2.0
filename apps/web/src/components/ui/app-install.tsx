'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { showsInstallBanner } from '@/lib/install-banner';
import styles from './app-install.module.css';

// Registers the service worker and offers "Install Fendora" once per device.
// Android/desktop Chrome fire `beforeinstallprompt`; iPhone Safari has no
// prompt, so we show the Share → Add to Home Screen hint instead.
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
const DISMISSED_KEY = 'fendora-install-dismissed';

const remembered = () => { try { return window.localStorage.getItem(DISMISSED_KEY) === '1'; } catch { return false; } };
const remember = () => { try { window.localStorage.setItem(DISMISSED_KEY, '1'); } catch { /* private mode: banner may return next visit */ } };

export function AppInstall() {
  const pathname = usePathname() ?? '/';
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    const secure = window.location.protocol === 'https:' || window.location.hostname === 'localhost';
    if ('serviceWorker' in navigator && secure) {
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined);
    }
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone || remembered()) return;
    const ua = navigator.userAgent;
    const iosSafari = /iPhone|iPad|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    if (iosSafari) setIosHint(true);
    const onPrompt = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPromptEvent); };
    const onInstalled = () => { setPrompt(null); remember(); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  if ((!prompt && !iosHint) || !showsInstallBanner(pathname)) return null;
  const dismiss = () => { remember(); setPrompt(null); setIosHint(false); };
  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'accepted') remember();
    setPrompt(null);
  };

  return (
    <aside className={styles.banner} aria-label="Install the Fendora app">
      <img className={styles.icon} src="/app-icons/icon-192.png" alt="" width={40} height={40} />
      <p className={styles.text}>
        <strong>Get the Fendora app</strong>
        <span>{prompt ? 'Add Fendora to your home screen for quicker gifting.' : 'Tap Share, then “Add to Home Screen”.'}</span>
      </p>
      {prompt && <button type="button" className={styles.install} onClick={install}>Install</button>}
      <button type="button" className={styles.close} onClick={dismiss} aria-label="Not now">×</button>
    </aside>
  );
}
