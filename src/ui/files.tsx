import { useState } from 'preact/hooks';
import { t } from '../lib/i18n.ts';
import { store } from '../lib/store.ts';
import { sync } from '../lib/sync.ts';
import type { Attachment } from '../lib/types.ts';
import { uid } from '../lib/util.ts';
import { Icon } from './bits.tsx';
import { snack } from './state.ts';

export const MAX = 10 * 1024 * 1024;
export type NewFile = Omit<Attachment, 'calendar_id' | 'event_id'>;
export const size = (n: number) => (n > 1e6 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

/** Large camera photos are scaled down, so they load quickly and do not fill the storage. */
async function shrink(f: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 1.5e6) return f;
  try {
    const b = await createImageBitmap(f), k = Math.min(1, 2400 / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.86));
    return out && out.size < f.size ? out : f;
  } catch { return f; }
}
export async function takeFiles(list: File[]): Promise<NewFile[]> {
  const out: NewFile[] = [];
  for (const f of list) {
    const blob = await shrink(f);
    if (blob.size > MAX) { snack(t('tooBig', f.name)); continue; }
    const path = uid(), mime = blob.type || f.type, name = mime === 'image/jpeg' && !/\.jpe?g$/i.test(f.name) ? f.name.replace(/\.\w+$/, '') + '.jpg' : f.name;
    await store.putFile({ path, blob, uploaded: false });
    out.push({ id: uid(), path, file_name: name.slice(0, 300), mime, size: blob.size, edited_at: '', deleted: false });
  }
  return out;
}

export function FileRow({ a, onRemove }: { a: NewFile; onRemove?: () => void }) {
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    const b = await sync.getFile(a.path).catch(() => null);
    setBusy(false);
    if (!b) { snack(t('filePending')); return; }
    // Only images and PDFs open in the browser; anything else (HTML could run scripts here) is downloaded.
    const show = /^(image\/(jpeg|png|gif|webp|heic|avif)|application\/pdf)$/.test(a.mime);
    const l = document.createElement('a');
    l.href = URL.createObjectURL(new Blob([b], { type: show ? a.mime : 'application/octet-stream' }));
    if (show) l.target = '_blank'; else l.download = a.file_name;
    l.rel = 'noopener';
    l.click();
    setTimeout(() => URL.revokeObjectURL(l.href), 60000);
  };
  return (
    <div class="file">
      <button type="button" class="row grow" onClick={open} disabled={busy}><span class="ftype">{(a.file_name.split('.').pop() ?? '').slice(0, 4).toUpperCase()}</span><span class="grow el">{a.file_name}<small>{size(a.size)}</small></span></button>
      {onRemove && <button type="button" class="ib" aria-label={`${t('remove')}: ${a.file_name}`} onClick={onRemove}><Icon n="x" s={18} /></button>}
    </div>
  );
}
