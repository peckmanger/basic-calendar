// Called once a minute by the database (see 02_reminders.sql). Sends every reminder that is due.
import { createClient } from '@supabase/supabase-js';
import { type BatchCalendar, dueReminders, inZone, message } from '../_shared/due.ts';
import type { Ev } from '../_shared/recurrence.ts';
import { type ZoneChoice, zoneAt } from '../_shared/zone.ts';
import { newVapid, sendPush, type Vapid } from '../_shared/webpush.ts';

interface Sub { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; lang: string }
interface Batch { secret: string; vapid: Vapid | null; calendars: BatchCalendar[]; events: Ev[]; subs: Sub[]; zones?: Record<string, ZoneChoice> }

const url = Deno.env.get('SUPABASE_URL')!;
const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
const db = createClient(url, keys.default ?? Object.values(keys)[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  const { data, error } = await db.rpc('cal_reminder_batch');
  if (error) return new Response(error.message, { status: 500 });
  const batch = data as Batch;
  if (req.headers.get('x-cal-secret') !== batch.secret) return new Response('Forbidden', { status: 403 });

  let vapid = batch.vapid;
  if (!vapid) {
    const r = await db.rpc('cal_init_vapid', { p: await newVapid() });
    if (r.error) return new Response(r.error.message, { status: 500 });
    vapid = r.data as Vapid;
  }

  const now = Date.now();
  const have = new Set(batch.subs.map((s) => s.user_id));
  const due = dueReminders(batch.events, batch.calendars, now).filter((d) => have.has(d.user)).map((d) => inZone(d, zoneAt(batch.zones?.[d.user] ?? {}, now)));
  let sent = 0, failed = 0;
  if (due.length) {
    // Claim first: only the run that inserts the key sends it.
    const claim = await db.from('cal_sent').upsert(due.map((d) => ({ key: d.key })), { onConflict: 'key', ignoreDuplicates: true }).select('key');
    if (claim.error) return new Response(claim.error.message, { status: 500 });
    const mine = new Set(claim.data.map((x) => x.key));
    const gone = new Set<string>();
    await Promise.all(due.filter((d) => mine.has(d.key)).flatMap((d) => batch.subs.filter((s) => s.user_id === d.user).map(async (s) => {
      const body = { ...message(d, s.lang, now), tag: d.key, id: d.ev.id, date: new Date(d.start).toISOString().slice(0, 10) };
      for (let i = 0; i < 2; i++) {
        const st = await sendPush(s, body, url, vapid!).catch(() => 0);
        if (st >= 200 && st < 300) { sent++; return; }
        if (st === 404 || st === 410) { gone.add(s.id); return; }
      }
      failed++;
    })));
    if (gone.size) await db.from('cal_push_subs').delete().in('id', [...gone]);
  }

  // Once a day, remove files that nothing has used for 30 days.
  const d = new Date(now);
  if (d.getUTCHours() === 3 && d.getUTCMinutes() === 0) {
    const orphans = await db.rpc('cal_cleanup');
    if (orphans.data?.length) await db.storage.from('cal-files').remove(orphans.data);
  }
  return Response.json({ due: due.length, sent, failed });
});
