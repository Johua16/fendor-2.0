'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { uploadProductImage } from '../../lib/client/marketplace';
import { Icon } from '../ui/icon';
import styles from './product-images-field.module.css';

/** Cover plus up to 7 more (server limit: MAX_GALLERY in catalogue.ts). */
export const MAX_PRODUCT_IMAGES = 8;

type Props = {
  images: string[];
  onChange: (images: string[]) => void;
  onNotice: (message: string) => void;
  onBusy?: (busy: boolean) => void;
  disabled?: boolean;
};

/** Splits the ordered list into the API's cover image and extra gallery images. */
export function productImagePayload(images: string[]) {
  return { imagePath: images[0] ?? null, galleryPaths: images.slice(1) };
}

/**
 * Multiple product images (Stephen, 2026-12-06). The first image is the cover shown on cards.
 * Vendors add several at once and reorder with buttons, which work by touch on phones
 * (drag and drop does not).
 */
export function ProductImagesField({ images, onChange, onNotice, onBusy, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const room = MAX_PRODUCT_IMAGES - images.length;

  async function add(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length) return;
    const chosen = files.slice(0, Math.max(0, room));
    onNotice(files.length > chosen.length ? `Only ${MAX_PRODUCT_IMAGES} images per product. The first ${chosen.length} you chose will be added.` : '');
    onBusy?.(true);
    let next = images;
    const failed: string[] = [];
    // One at a time keeps each upload small for the server and the phone's connection.
    for (const [index, file] of chosen.entries()) {
      setUploading(chosen.length - index);
      try {
        const result = await uploadProductImage(file);
        next = [...next, result.imagePath];
        onChange(next);
      } catch (error) {
        failed.push(`${file.name}: ${error instanceof Error ? error.message : 'upload failed'}`);
      }
    }
    setUploading(0);
    onBusy?.(false);
    if (failed.length) onNotice(`Some images could not be uploaded. ${failed.join(' ')}`);
    else if (chosen.length) onNotice(`${chosen.length === 1 ? 'Image' : `${chosen.length} images`} added. Save the listing to use ${chosen.length === 1 ? 'it' : 'them'}.`);
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= images.length) return;
    const next = [...images];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  }

  const locked = disabled || uploading > 0;
  return <fieldset className={styles.field} disabled={disabled}>
    <legend>Product images</legend>
    <p className={styles.help}>Add up to {MAX_PRODUCT_IMAGES} photos. The first one is the cover customers see on product cards. JPEG, PNG or WebP, up to 5 MB each.</p>
    {images.length > 0 && <ol className={styles.grid}>
      {images.map((path, index) => <li key={path} className={index === 0 ? styles.cover : undefined}>
        <Image src={path} width={160} height={160} alt={`Product image ${index + 1}${index === 0 ? ' (cover)' : ''}`} unoptimized />
        {index === 0 ? <span className={styles.badge}>Cover</span> : <button type="button" className={styles.makeCover} disabled={locked} onClick={() => move(index, 0)}>Make cover</button>}
        <div className={styles.controls}>
          <button type="button" disabled={locked || index === 0} onClick={() => move(index, index - 1)} aria-label={`Move image ${index + 1} earlier`}><Icon name="chevron-left" size={16} /></button>
          <button type="button" disabled={locked || index === images.length - 1} onClick={() => move(index, index + 1)} aria-label={`Move image ${index + 1} later`}><Icon name="chevron-right" size={16} /></button>
          <button type="button" className={styles.remove} disabled={locked} onClick={() => onChange(images.filter((_, i) => i !== index))} aria-label={`Remove image ${index + 1}`}><Icon name="x" size={16} /></button>
        </div>
      </li>)}
    </ol>}
    {room > 0 && <button type="button" className={styles.add} disabled={locked} onClick={() => input.current?.click()}>
      <Icon name="image" size={22} />
      <span>{uploading ? `Uploading… ${uploading} left` : images.length ? `Add more photos (${room} left)` : 'Add photos'}</span>
    </button>}
    <input ref={input} className={styles.file} type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={add} tabIndex={-1} aria-hidden="true" />
  </fieldset>;
}
