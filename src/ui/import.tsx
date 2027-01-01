// Shows the calendars found in the picked files and where each one goes.
import { useState } from 'preact/hooks';
import { t } from '../lib/i18n.ts';
import { importIcs } from '../lib/ics.ts';
import { type Source, targets } from '../lib/importer.ts';
import type { Item } from '../lib/series.ts';
import { COLORS, store } from '../lib/store.ts';
import { Dialog } from './bits.tsx';
import { Select } from './menu.tsx';
import { closeAll, pop, run, snack } from './state.ts';

const NEW = 'new', SKIP = 'skip';
export function ImportDialog({ sources }: { sources: Source[] }) {
  const [to, setTo] = useState(() => targets(sources, store.cals.filter((c) => store.role(c) === 'owner')).map((x) => x ?? NEW));
  const [fresh] = useState(() => {
    // Calendars without a colour in the file get one that is still free.
    const used = new Set([...store.cals.map((c) => store.color(c)), ...sources.map((s) => s.color)]);
    return sources.map((s, i) => { const color = s.color ?? COLORS.find((c) => !used.has(c)) ?? COLORS[i % COLORS.length]; used.add(color); return store.newCalendar(s.name || t('cal'), color); });
  });
  const go = () => {
    const items: Item[] = [];
    let n = 0, cals = 0, bad = 0;
    sources.forEach((s, i) => {
      if (to[i] === SKIP) return;
      const id = to[i] === NEW ? fresh[i].id : to[i];
      if (to[i] === NEW) { items.push({ table: 'calendars', after: fresh[i] }); cals++; }
      const r = importIcs(s.text, id, (x) => { const e = store.events.get(x); return !!e && !e.deleted && e.calendar_id === id; });
      n += r.events.length; bad += r.skipped;
      for (const after of r.events) items.push({ table: 'events', after });
    });
    closeAll();
    if (!items.length) { snack(t('importHave')); return; }
    void run(items, [cals && t(cals === 1 ? 'impCal' : 'impCals', cals), t(n === 1 ? 'imported1' : 'imported', n), bad && t('skipped', bad)].filter(Boolean).join(', '));
  };
  return (
    <Dialog title={t('import')} onClose={pop} head={<button type="button" class="prim" disabled={to.every((x) => x === SKIP)} onClick={go}>{t('impGo')}</button>}>
      <p class="sub">{t('impSub')}</p>
      {sources.map((s, i) => (
        <div class="fl" key={i}><span><b>{fresh[i].name}</b> · {t(s.count === 1 ? 'impN1' : 'impN', s.count)}</span>
          <Select label={`${t('importTo')}: ${fresh[i].name}`} value={to[i]} onPick={(v) => setTo(to.map((x, j) => (j === i ? v : x)))} items={[{ v: NEW, l: t('impNew', fresh[i].name), c: fresh[i].color }, ...store.cals.filter((c) => store.canEdit(c.id)).map((c) => ({ v: c.id, l: c.name, c: store.color(c) })), { v: SKIP, l: t('impSkip') }]} />
        </div>
      ))}
    </Dialog>
  );
}
