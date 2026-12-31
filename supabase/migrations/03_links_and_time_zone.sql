-- Video call links and other links on events, and reminders that name the time in the zone the person is using.
-- Can be run more than once.
alter table public.cal_events add column if not exists video_url text not null default '' check (length(video_url) <= 2000);
alter table public.cal_events add column if not exists links jsonb not null default '[]' check (jsonb_typeof(links) = 'array' and length(links::text) <= 60000);

create or replace function public.cal_reminder_batch() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'secret', (select secret from cal_private.config),
    'vapid', (select vapid from cal_private.config),
    'subs', (select coalesce(jsonb_agg(s), '[]') from public.cal_push_subs s),
    'zones', (select coalesce(jsonb_object_agg(s.id, jsonb_build_object('tzHome', s.data -> 'tzHome', 'tzNow', s.data -> 'tzNow', 'tzUntil', s.data -> 'tzUntil')), '{}')
      from public.cal_settings s where not s.deleted),
    'calendars', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'reminders', c.reminders, 'reminders_all_day', c.reminders_all_day,
      'users', (select coalesce(jsonb_agg(u.id), '[]') from (select c.owner as id union select m.user_id from public.cal_members m where m.calendar_id = c.id) u
        where not exists (select 1 from public.cal_settings s where s.id = u.id and s.data -> 'muted' ? c.id::text)))), '[]')
      from public.cal_calendars c where not c.deleted),
    'events', (select coalesce(jsonb_agg(e), '[]') from public.cal_events e join public.cal_calendars c on c.id = e.calendar_id
      where not e.deleted and not c.deleted and (
        (e.rrule is null and e.start_local between (now() at time zone 'UTC') - interval '3 days' and (now() at time zone 'UTC') + interval '33 days')
        or e.master_id is not null
        or (e.rrule is not null and coalesce(substring(e.rrule from 'UNTIL=(\d{8})'), '99999999') >= to_char(now() - interval '3 days', 'YYYYMMDD')))))
$$;
