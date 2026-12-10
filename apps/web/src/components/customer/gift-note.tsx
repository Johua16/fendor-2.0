import styles from './gift-note.module.css';

/** Live preview of the gift message as a small note card (premium pass, 2026-12-10). */
export function GiftNote({ message, recipient }: { message?: string; recipient?: string }) {
  const text = message?.trim();
  return <figure className={styles.note} aria-label="Preview of your gift message">
    <span className={styles.ribbon} aria-hidden="true" />
    <small>{recipient?.trim() ? `For ${recipient.trim()}` : 'A gift for you'}</small>
    <blockquote className={text ? '' : styles.placeholder}>{text || 'Your message will appear here, just as your recipient will read it.'}</blockquote>
    <figcaption>Sent with love through Fendora</figcaption>
  </figure>;
}
