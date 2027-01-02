import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { CLOUD, SUPABASE_KEY, SUPABASE_URL } from './config.ts';
import { t } from './i18n.ts';
import { fromCloud, toCloud } from './icons.ts';
import { pullSauger, pullSaugerIfDue } from './sauger.ts';
import { store } from './store.ts';
import type { Member, Row, Table, Tables } from './types.ts';

export type AuthStep = 'none' | 'login' | 'code' | 'enroll' | 'password' | 'in';
const REMOTE: Record<Table, string> = { calendars: 'cal_calendars', events: 'cal_events', attachments: 'cal_attachments', settings: 'cal_settings' };
const ORDER: Table[] = ['calendars', 'events', 'attachments', 'settings'];
const PAGE = 1000;

// Links in invitation and reset emails land here with their type in the address, or with an error if they are used up.
const link = /type=(invite|recovery)/.exec(location.hash)?.[1];
const badLink = /[#&]error(_code)?=/.test(location.hash);
// Whose reset is not finished yet. Kept on the device, because people leave for their authenticator app in between and the page may be loaded anew.
const RESET = 'basic-calendar:reset';
export const supa: SupabaseClient = CLOUD ? createClient(SUPABASE_URL, SUPABASE_KEY) : (null as unknown as SupabaseClient);

class Sync {
  step: AuthStep = CLOUD ? 'login' : 'none';
  checked = !CLOUD;
  /** The address came from an email link that no longer works. */
  badLink = badLink;
  /** The person never had a password: they came by invitation. */
  firstPassword = false;
  private reset = link === 'recovery';
  notify: (m: string) => void = () => {};
  private timer = 0;
  private running: Promise<void> | null = null;
  private again = false;
  private channel: RealtimeChannel | null = null;

  async start() {
    if (!CLOUD) { await store.seed(); await store.startReminders(); void pullSaugerIfDue(); return; }
    store.onDirty = () => this.soon(400);
    supa.auth.onAuthStateChange((ev) => {
      if (ev === 'PASSWORD_RECOVERY') this.reset = true;
      // Never call supabase inside this callback: it holds the session lock.
      if (ev !== 'INITIAL_SESSION') setTimeout(() => void this.check(), 0);
    });
    addEventListener('online', () => { store.online = true; store.emit(); void this.check(); });
    addEventListener('offline', () => { store.online = false; store.emit(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.soon(0); });
    setInterval(() => { if (document.visibilityState === 'visible') this.soon(0); }, 60000);
    await this.check();
  }

  async check() {
    const { data, error } = await supa.auth.getSession();
    const s = data.session;
    if (!s) this.step = 'login';
    else {
      const aal = (await supa.auth.mfa.getAuthenticatorAssuranceLevel()).data;
      if (this.reset) { this.reset = false; localStorage.setItem(RESET, s.user.id); }
      // Someone who came by a link, never typed a password and never set one here has none yet, and could not sign in again.
      const typed = !aal || aal.currentAuthenticationMethods.some((m) => (typeof m === 'string' ? m : m.method) === 'password');
      const resets = localStorage.getItem(RESET) === s.user.id, ask = resets || (!typed && !s.user.user_metadata?.cal_password);
      this.firstPassword = ask && !resets;
      if (aal?.currentLevel === 'aal2') this.step = ask ? 'password' : 'in';
      // The session only remembers factors from when it was issued, so ask the server before offering a first-time setup.
      else if (aal?.nextLevel === 'aal2') this.step = 'code';
      else {
        const f = await supa.auth.mfa.listFactors();
        if (f.error) { this.step = 'login'; this.checked = true; store.emit(); return; }
        // The password comes before the authenticator app. Once that is set up, Supabase wants its code before it changes a password.
        this.step = f.data.totp.length ? 'code' : ask ? 'password' : 'enroll';
      }
    }
    // Offline with an expired session: keep showing this device's data.
    if (this.step === 'login' && error && !navigator.onLine) this.step = 'in';
    this.checked = true;
    if (this.step === 'in' && s) { await store.adopt(s.user.id, s.user.email ?? ''); this.listen(); this.soon(0); }
    store.emit();
  }
  async setPassword(password: string) {
    let { error } = await supa.auth.updateUser({ password, data: { cal_password: true } });
    if (error?.code === 'same_password') ({ error } = await supa.auth.updateUser({ data: { cal_password: true } }));
    if (!error) { localStorage.removeItem(RESET); await this.check(); }
    return error;
  }
  /** Someone who signed in on this device before may look at their calendar without a connection. */
  get showApp() { return this.step === 'none' || this.step === 'in' || (!this.checked && store.user !== 'local') || (!store.online && store.user !== 'local' && this.step === 'login'); }

  private listen() {
    if (this.channel) return;
    this.channel = supa.channel('calendar');
    for (const table of ['cal_calendars', 'cal_members', 'cal_events', 'cal_attachments', 'cal_settings']) this.channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => this.soon(300));
    this.channel.subscribe();
  }

  soon(ms: number) {
    if (this.step !== 'in' || !navigator.onLine) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.run(), ms);
  }
  async run(): Promise<void> {
    if (this.step !== 'in') return;
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      store.syncState = 'busy';
      try {
        do { this.again = false; await this.push(); await this.pull(); await this.uploadFiles(); } while (this.again);
        store.syncState = 'idle';
      } catch (e) {
        console.warn('sync', e);
        store.syncState = 'error';
      }
      store.synced();
      if (store.syncState === 'idle') void pullSaugerIfDue();
    })();
    await this.running;
    this.running = null;
  }

  /** For the button: syncs now and says how it went. */
  async refresh() {
    if (!navigator.onLine) { this.notify(t('offline')); return; }
    if (this.step !== 'in') await this.check();
    await this.run();
    const ok = this.step === 'in' && store.syncState === 'idle', sauger = !ok || await pullSauger().then(() => true, (e) => { console.warn('sauger', e); return false; });
    this.notify(t(!ok ? 'syncErr' : sauger ? 'fresh' : 'sgFail'));
  }

  private async push() {
    for (const tb of ORDER) {
      const ids = [...store.dirty.keys()].filter((k) => k.startsWith(tb + ':')).map((k) => k.slice(tb.length + 1));
      for (let i = 0; i < ids.length; i += 200) {
        const rows = ids.slice(i, i + 200).map((id) => store.get(tb, id)).filter((r) => !!r);
        await this.send(tb, rows);
      }
    }
  }
  private async send(tb: Table, rows: Tables[Table][]) {
    if (!rows.length) return;
    // deno-lint-ignore no-explicit-any
    const body = rows.map((r) => { const { updated_at: _u, ...x } = (tb === 'events' ? toCloud(r as Tables['events']) : r) as any; if (tb === 'calendars') delete x.owner_email; return x; });
    const { error, status } = await supa.from(REMOTE[tb]).upsert(body);
    if (!error) { for (const r of rows) await store.clean(tb, r.id, r.edited_at); return; }
    // Refused for good: missing rights (42501), calendar gone (23503) or a value the server rejects (22*, 23*).
    if (!/^(42501|22|23)/.test(error.code ?? '') || status === 401) throw error;
    if (rows.length > 1) { for (const r of rows) await this.send(tb, [r]); return; }
    const now = await supa.from(REMOTE[tb]).select('*').eq('id', rows[0].id).maybeSingle();
    if (now.error) throw now.error;
    await store.drop(tb, [rows[0].id]);
    if (now.data) await store.applyRemote(tb, incoming(tb, [now.data]));
    this.notify(t('rejected'));
  }

  private async page(tb: Table, since: string | null, cals?: string[]): Promise<string | null> {
    let last = since, from = 0;
    for (;;) {
      let q = supa.from(REMOTE[tb]).select('*').order('updated_at').order('id').range(from, from + PAGE - 1);
      if (since) q = q.gte('updated_at', since);
      if (cals) q = q.in('calendar_id', cals);
      const { data, error } = await q;
      if (error) throw error;
      const rows = data as (Row & { updated_at: string })[];
      await store.applyRemote(tb, incoming(tb, rows));
      if (rows.length) { const u = rows[rows.length - 1].updated_at; if (!last || u > last) last = u; }
      // The server may cap pages below what was asked for, so only an empty page ends the list.
      if (!rows.length) return last;
      from += rows.length;
    }
  }

  private async pull() {
    const [c, m, s] = await Promise.all([supa.from('cal_calendars').select('*'), supa.from('cal_members').select('*'), supa.from('cal_settings').select('*')]);
    const err = c.error ?? m.error ?? s.error;
    if (err) throw err;
    const seen = new Set<string>((await store.meta<string[]>('known')) ?? []);
    const now = c.data!.map((x) => x.id as string);
    await store.applyRemote('calendars', c.data!);
    await store.applyRemote('settings', s.data!);
    await store.setMembers(m.data as Member[]);
    if (!s.data!.length && store.firstSettings) await store.setSettings(store.firstSettings);
    store.firstSettings = null;

    // Calendars that are no longer visible to this account leave the device.
    const lost = [...store.calendars.keys()].filter((id) => !now.includes(id) && !store.dirty.has('calendars:' + id));
    if (lost.length) {
      const l = new Set(lost);
      for (const tb of ['events', 'attachments'] as const) await store.drop(tb, [...store[tb].values()].filter((r) => l.has(r.calendar_id)).map((r) => r.id));
      await store.drop('calendars', lost);
    }
    const fresh = now.filter((id) => !seen.has(id));
    for (const tb of ['events', 'attachments'] as const) {
      if (fresh.length) await this.page(tb, null, fresh);
      const key = 'cursor:' + tb, old = await store.meta<string>(key);
      // Look back a little: a slow write can appear with an earlier time than one already seen.
      const since = old ? new Date(Date.parse(old) - 15000).toISOString() : null;
      const last = old || fresh.length < now.length || !now.length ? await this.page(tb, since) : newest(store[tb].values());
      if (last) await store.setMeta(key, last);
    }
    await store.setMeta('known', now);
    if (!now.length || !c.data!.some((x) => x.owner === store.user && !x.deleted)) { if (!store.cals.some((x) => store.role(x) === 'owner')) await store.seed(); }
    await store.startReminders();
  }

  private async uploadFiles() {
    for (const f of await store.pendingFiles()) {
      const row = [...store.attachments.values()].find((a) => a.path === f.path);
      if (!row || row.deleted) continue;
      const { error } = await supa.storage.from('cal-files').upload(f.path, f.blob, { contentType: row.mime || 'application/octet-stream' });
      if (error && !/exists|duplicate/i.test(error.message)) { console.warn('upload', error.message); store.syncState = 'error'; continue; }
      await store.putFile({ ...f, uploaded: true });
    }
  }
  async getFile(path: string): Promise<Blob | null> {
    const f = await store.file(path);
    if (f) return f.blob;
    if (!CLOUD || this.step !== 'in') return null;
    const { data } = await supa.storage.from('cal-files').download(path);
    if (data) await store.putFile({ path, blob: data, uploaded: true });
    return data;
  }

  async signOut() {
    if (this.channel) { await supa.removeChannel(this.channel); this.channel = null; }
    await supa.auth.signOut({ scope: 'local' });
    await store.signOut();
    this.step = 'login';
    store.emit();
  }
}
const incoming = (tb: Table, rows: unknown[]) => (tb === 'events' ? (rows as Tables['events'][]).map(fromCloud) : rows) as Tables[Table][];
const newest = (rows: Iterable<unknown>) => { let m: string | null = null; for (const r of rows) { const u = (r as { updated_at?: string }).updated_at; if (u && (!m || u > m)) m = u; } return m; };
export const sync = new Sync();
