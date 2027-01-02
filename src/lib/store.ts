// All data lives in IndexedDB first. The screen reads from memory, every change is written locally and marked for sync.
import { deleteDB, type IDBPDatabase, openDB } from 'idb';
import { expand, type Occ } from '../../supabase/functions/_shared/recurrence.ts';
import { fromCloud } from './icons.ts';
import { setLang, t } from './i18n.ts';
import type { Attachment, Calendar, Ev, Member, Settings, SettingsRow, Table, Tables } from './types.ts';
import { zoneAt } from '../../supabase/functions/_shared/zone.ts';
import { deviceZone, hashId, setZone, uid, zone } from './util.ts';

const DB = 'basic-calendar';
export const LOCAL_USER = 'local';
export const COLORS = ['blue', 'red', 'yellow', 'green', 'purple', 'orange', 'sky', 'cyan', 'teal', 'mint', 'lime', 'olive', 'amber', 'coral', 'crimson', 'pink', 'magenta', 'lavender', 'indigo', 'navy', 'brown', 'sand', 'grey', 'graphite'];
const DEFAULTS: Settings = { lang: 'de', look: 'classic', theme: 'auto', monthScroll: 'y', holidays: true, state: '', holidayColor: 'hol', holidayFlag: false, tzHome: '', tzMore: [], tzNow: '', tzUntil: '', hidden: [], muted: [], colors: {}, sets: [], sauger: null, defCal: '', remind: [1440], remindAll: [900], count: [] };
/** What calendars started with before the default could be chosen. */
const BEFORE = { remind: [15], remindAll: [-540] };
const same = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

export interface FileRec { path: string; blob: Blob; uploaded: boolean }
export interface Change { table: Table; before: Row1 | null; after: Row1 }
type Row1 = Tables[Table];

class Store {
  user = LOCAL_USER;
  email = '';
  ready = false;
  calendars = new Map<string, Calendar>();
  events = new Map<string, Ev>();
  attachments = new Map<string, Attachment>();
  settingsRows = new Map<string, SettingsRow>();
  members: Member[] = [];
  dirty = new Map<string, string>(); // "table:id" -> edited_at of the unsynced version
  version = 0;
  online = navigator.onLine;
  syncState: 'idle' | 'busy' | 'error' = 'idle';
  onDirty: () => void = () => {};
  private db!: IDBPDatabase;
  private subs = new Set<() => void>();
  private bc = 'BroadcastChannel' in globalThis ? new BroadcastChannel(DB) : null;
  private occ = new Map<string, Occ[]>();

  async open() {
    this.db = await openDB(DB, 1, {
      upgrade(db) {
        for (const s of ['calendars', 'events', 'attachments', 'settings']) db.createObjectStore(s, { keyPath: 'id' });
        for (const s of ['meta', 'dirty']) db.createObjectStore(s);
        db.createObjectStore('files', { keyPath: 'path' });
      },
      blocking: () => { this.db.close(); location.reload(); },
    });
    await this.load();
    if (this.bc) this.bc.onmessage = (e) => { if (e.data === 'reset') location.reload(); else void this.load(); };
    this.ready = true;
    this.emit();
  }
  private async load() {
    const [c, e, a, s, m, dk, dv, u, em] = await Promise.all([
      this.db.getAll('calendars'), this.db.getAll('events'), this.db.getAll('attachments'), this.db.getAll('settings'), this.db.get('meta', 'members'),
      this.db.getAllKeys('dirty'), this.db.getAll('dirty'), this.db.get('meta', 'user'), this.db.get('meta', 'email')]);
    const map = <T extends { id: string }>(x: T[]) => new Map(x.map((r) => [r.id, r]));
    this.calendars = map(c); this.events = map(e.map((x) => fromCloud({ ...x, video_url: x.video_url ?? '', links: x.links ?? [], flight: x.flight ?? null }))); this.attachments = map(a); this.settingsRows = map(s);
    this.members = m ?? []; this.user = u ?? LOCAL_USER; this.email = em ?? '';
    this.dirty = new Map(dk.map((k, i) => [k as string, dv[i]]));
    this.emit();
  }
  subscribe(fn: () => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }
  emit() { this.version++; this.occ.clear(); setLang(this.settings.lang); if (!this.held) setZone(this.zone); for (const s of this.subs) s(); }

  private map(tb: Table): Map<string, Row1> { return (tb === 'settings' ? this.settingsRows : this[tb]) as Map<string, Row1>; }
  get(tb: Table, id: string) { return this.map(tb).get(id); }

  // ---- settings
  get settingsId() { return this.user === LOCAL_USER ? hashId(LOCAL_USER) : this.user; }
  get settings(): Settings { return { ...DEFAULTS, ...this.settingsRows.get(this.settingsId)?.data }; }
  setSettings(p: Partial<Settings>) {
    const old = this.settingsRows.get(this.settingsId)?.data ?? {};
    return this.put('settings', [{ id: this.settingsId, data: { ...old, ...p }, edited_at: '', deleted: false }]);
  }

  /**
   * Changes the default reminders. They are kept on the calendars, where the server reads them, so every own calendar that
   * still has the old default gets the new one. Events without reminders of their own follow their calendar.
   */
  setReminders(p: Partial<Pick<Settings, 'remind' | 'remindAll'>>, old: Pick<Settings, 'remind' | 'remindAll'> = this.settings) {
    const data = { ...this.settingsRows.get(this.settingsId)?.data, ...p }, items: { table: Table; after: Row1 }[] = [{ table: 'settings', after: { id: this.settingsId, data, edited_at: '', deleted: false } }];
    for (const c of this.cals) {
      if (this.role(c) !== 'owner') continue;
      const after = { ...c, reminders: p.remind && same(c.reminders, old.remind) ? p.remind : c.reminders, reminders_all_day: p.remindAll && same(c.reminders_all_day, old.remindAll) ? p.remindAll : c.reminders_all_day };
      if (after.reminders !== c.reminders || after.reminders_all_day !== c.reminders_all_day) items.push({ table: 'calendars', after });
    }
    return this.commit(items);
  }
  /** Once per person: calendars that still have the first default (15 minutes) move to the new one. Needs the settings from the server. */
  async startReminders() {
    if (!this.settingsRows.get(this.settingsId)?.data.remind) await this.setReminders({ remind: DEFAULTS.remind, remindAll: DEFAULTS.remindAll }, BEFORE);
  }

  /** The person's standard zone. */
  get home() { return this.settings.tzHome || deviceZone(); }
  /** The zone in use now, which goes back to the standard one on the chosen day. */
  get zone() { const s = this.settings; return zoneAt({ ...s, tzHome: this.home }, Date.now()) ?? this.home; }
  /** Called now and then, as the zone can change with the date or when the device travels. */
  checkZone() { if (!this.held && this.zone !== zone()) this.emit(); }
  private held = false;
  holdZone(on: boolean) { if (this.held === on) return; this.held = on; this.checkZone(); }

  // ---- reading
  role(c: Calendar): 'owner' | 'editor' | 'viewer' {
    if (this.user === LOCAL_USER || c.owner === this.user) return 'owner';
    return this.members.find((m) => m.calendar_id === c.id && m.user_id === this.user)?.role ?? 'viewer';
  }
  canEdit(calendarId: string) { const c = this.calendars.get(calendarId); return !!c && !c.deleted && this.role(c) !== 'viewer'; }
  get cals(): Calendar[] {
    return [...this.calendars.values()].filter((c) => !c.deleted).sort((a, b) => +(this.role(a) !== 'owner') - +(this.role(b) !== 'owner') || a.name.localeCompare(b.name));
  }
  shared(c: Calendar) { return this.user !== LOCAL_USER && c.owner !== this.user; }
  /** Where a new event goes: the calendar chosen in Settings, otherwise the one used last on this device. */
  get newCal(): string {
    const s = this.settings, all = this.cals.filter((c) => this.canEdit(c.id)), seen = all.filter((c) => !s.hidden.includes(c.id)), last = localStorage.getItem('basic-calendar:cal');
    return (all.find((c) => c.id === s.defCal) ?? seen.find((c) => c.id === last) ?? all.find((c) => c.id === hashId(this.user + 'private')) ?? seen[0] ?? all[0])?.id ?? '';
  }
  color(c: Calendar) { return this.settings.colors[c.id] ?? c.color; }
  private live(all: boolean): Ev[] {
    const hidden = new Set(this.settings.hidden), ok = new Set(this.cals.filter((c) => all || !hidden.has(c.id)).map((c) => c.id));
    return [...this.events.values()].filter((e) => ok.has(e.calendar_id));
  }
  occurrences(from: number, to: number, all = false): Occ[] {
    const k = `${from}|${to}|${all}`;
    let o = this.occ.get(k);
    if (!o) this.occ.set(k, (o = expand(this.live(all), from, to, zone())));
    return o;
  }
  /** Attachments belong to the whole series, also when looking at one changed occurrence. */
  files(e: Ev) { const ids = [e.id, e.master_id]; return [...this.attachments.values()].filter((a) => !a.deleted && ids.includes(a.event_id)); }
  overrides(master: string) { return [...this.events.values()].filter((e) => e.master_id === master && !e.deleted); }

  // ---- writing
  async put<T extends Table>(tb: T, rows: Tables[T][]): Promise<Change[]> { return this.commit(rows.map((after) => ({ table: tb, after }))); }
  async commit(items: { table: Table; after: Row1 }[]): Promise<Change[]> {
    if (!items.length) return [];
    const out: Change[] = [];
    for (const { table, after } of items) {
      const before = this.map(table).get(after.id) ?? null;
      // Never older than the version it replaces, even if this device's clock is slow.
      const at = new Date(Math.max(Date.now(), before?.edited_at ? Date.parse(before.edited_at) + 1 : 0)).toISOString(), row = { ...after, edited_at: at } as Row1;
      this.map(table).set(row.id, row);
      this.dirty.set(`${table}:${row.id}`, at);
      out.push({ table, before, after: row });
    }
    this.emit();
    const tx = this.db.transaction(['calendars', 'events', 'attachments', 'settings', 'dirty'], 'readwrite');
    for (const c of out) { void tx.objectStore(c.table).put(c.after); void tx.objectStore('dirty').put(c.after.edited_at, `${c.table}:${c.after.id}`); }
    await tx.done;
    this.bc?.postMessage('load');
    this.onDirty();
    return out;
  }
  /** Puts back what was there before a set of changes; rows that did not exist become deleted. */
  revert(ch: Change[]) {
    const first = new Map<string, Change>();
    for (const c of ch) if (!first.has(c.table + c.after.id)) first.set(c.table + c.after.id, c);
    return this.commit([...first.values()].map((c) => ({ table: c.table, after: c.before ?? ({ ...c.after, deleted: true } as Row1) })));
  }

  // ---- used by sync
  async applyRemote(tb: Table, rows: Row1[]) {
    const tx = this.db.transaction([tb, 'dirty'], 'readwrite');
    for (const r of rows) {
      const k = `${tb}:${r.id}`, mine = this.dirty.get(k);
      if (mine && Date.parse(mine) > Date.parse(r.edited_at)) continue;
      if (mine) { this.dirty.delete(k); void tx.objectStore('dirty').delete(k); }
      this.map(tb).set(r.id, r);
      void tx.objectStore(tb).put(r);
    }
    await tx.done;
  }
  async clean(tb: Table, id: string, at: string) {
    const k = `${tb}:${id}`;
    if (this.dirty.get(k) === at) { this.dirty.delete(k); await this.db.delete('dirty', k); }
  }
  /** Removes rows from this device only, e.g. after a calendar is no longer shared. */
  async drop(tb: Table, ids: string[]) {
    const tx = this.db.transaction([tb, 'dirty'], 'readwrite');
    for (const id of ids) { this.map(tb).delete(id); this.dirty.delete(`${tb}:${id}`); void tx.objectStore(tb).delete(id); void tx.objectStore('dirty').delete(`${tb}:${id}`); }
    await tx.done;
  }
  meta<T>(k: string): Promise<T | undefined> { return this.db.get('meta', k); }
  setMeta(k: string, v: unknown) { return this.db.put('meta', v, k); }
  async setMembers(m: Member[]) { this.members = m; await this.setMeta('members', m); }
  synced() { this.emit(); this.bc?.postMessage('load'); }

  // ---- files
  file(path: string): Promise<FileRec | undefined> { return this.db.get('files', path); }
  putFile(f: FileRec) { return this.db.put('files', f); }
  async pendingFiles(): Promise<FileRec[]> { return ((await this.db.getAll('files')) as FileRec[]).filter((f) => !f.uploaded); }

  // ---- accounts
  newCalendar(name: string, color: string, id = uid()): Calendar {
    return { id, owner: this.user, owner_email: this.email, name, color, reminders: this.settings.remind, reminders_all_day: this.settings.remindAll, edited_at: '', deleted: false };
  }
  async seed() {
    if (this.cals.some((c) => this.role(c) === 'owner')) return;
    // Fixed ids, so two devices starting at the same time do not create the set twice.
    await this.put('calendars', ([['private', t('defPrivate'), 'blue'], ['work', t('defWork'), 'green'], ['family', t('defFamily'), 'yellow']] as const).map(([k, n, c]) => this.newCalendar(n, c, hashId(this.user + k))));
  }
  /** Binds this device to an account. Events made before signing in for the first time move into it. */
  async adopt(user: string, email: string) {
    if (this.user === user) { if (email && email !== this.email) { this.email = email; await this.setMeta('email', email); } return; }
    const own = this.user === LOCAL_USER && [...this.events.values()].some((e) => !e.deleted);
    const cals = own ? this.cals : [], evs = own ? [...this.events.values()].filter((e) => !e.deleted) : [], atts = own ? [...this.attachments.values()].filter((a) => !a.deleted) : [];
    const keep = this.user === LOCAL_USER ? this.settingsRows.get(this.settingsId)?.data : undefined;
    if (!own) await this.wipe();
    else for (const tb of ['calendars', 'events', 'attachments', 'settings'] as Table[]) await this.drop(tb, [...this.map(tb).keys()]);
    this.user = user; this.email = email;
    await this.setMeta('user', user); await this.setMeta('email', email);
    const used = new Set(evs.map((e) => e.calendar_id));
    const ids = new Map<string, string>(cals.map((c) => [c.id, uid()]));
    await this.commit([
      ...cals.filter((c) => used.has(c.id)).map((c) => ({ table: 'calendars' as const, after: { ...c, id: ids.get(c.id)!, owner: user, owner_email: email } })),
      ...evs.filter((e) => ids.has(e.calendar_id)).map((e) => ({ table: 'events' as const, after: { ...e, calendar_id: ids.get(e.calendar_id)! } })),
      ...atts.filter((a) => ids.has(a.calendar_id)).map((a) => ({ table: 'attachments' as const, after: { ...a, calendar_id: ids.get(a.calendar_id)! } })),
    ]);
    if (keep) this.firstSettings = { lang: keep.lang, look: keep.look, holidays: keep.holidays, state: keep.state, ...(keep.remind && { remind: keep.remind, remindAll: keep.remindAll }), defCal: used.has(keep.defCal ?? '') ? ids.get(keep.defCal!) ?? '' : '' };
    this.emit();
  }
  /** Choices made before signing in; used only when the account has none yet. */
  firstSettings: Partial<Settings> | null = null;
  async wipe() {
    const names = ['calendars', 'events', 'attachments', 'settings', 'dirty', 'meta', 'files'];
    const tx = this.db.transaction(names, 'readwrite');
    for (const n of names) void tx.objectStore(n).clear();
    await tx.done;
    for (const m of [this.calendars, this.events, this.attachments, this.settingsRows, this.dirty]) m.clear();
    this.members = []; this.user = LOCAL_USER; this.email = '';
  }
  async signOut() { await this.wipe(); this.bc?.postMessage('reset'); this.emit(); }
  destroy() { this.db.close(); return deleteDB(DB); }
}
export const store = new Store();
