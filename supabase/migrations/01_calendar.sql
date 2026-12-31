-- Basic Calendar: tables, access rules and file storage.
-- Everything is prefixed with cal_ so it can live beside other apps in the same project.
-- Every rule requires a session that passed the second sign-in step (aal2).

create schema if not exists cal_private;

create table public.cal_calendars (
  id uuid primary key,
  owner uuid not null references auth.users on delete cascade,
  owner_email text not null default '',
  name text not null check (length(name) between 1 and 200),
  color text not null check (length(color) <= 20),
  reminders int[] not null default '{15}' check (cardinality(reminders) <= 10),
  reminders_all_day int[] not null default '{-540}' check (cardinality(reminders_all_day) <= 10),
  edited_at timestamptz not null,
  updated_at timestamptz not null default clock_timestamp(),
  deleted boolean not null default false
);
create index on public.cal_calendars (owner);

create table public.cal_members (
  calendar_id uuid not null references public.cal_calendars on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  email text not null,
  role text not null check (role in ('viewer', 'editor')),
  primary key (calendar_id, user_id)
);
create index on public.cal_members (user_id);

create table public.cal_events (
  id uuid primary key,
  calendar_id uuid not null references public.cal_calendars on delete cascade,
  title text not null default '' check (length(title) <= 1000),
  notes text not null default '' check (length(notes) <= 20000),
  location text not null default '' check (length(location) <= 1000),
  lat double precision,
  lng double precision,
  all_day boolean not null default false,
  start_local timestamp not null,
  end_local timestamp not null,
  tz text not null check (length(tz) <= 64),
  rrule text check (length(rrule) <= 500),
  exdates timestamp[] not null default '{}',
  master_id uuid,
  original_start timestamp,
  cancelled boolean not null default false,
  reminders int[] check (cardinality(reminders) <= 10),
  edited_at timestamptz not null,
  updated_at timestamptz not null default clock_timestamp(),
  deleted boolean not null default false,
  check (end_local >= start_local),
  check ((master_id is null) = (original_start is null))
);
create index on public.cal_events (calendar_id, updated_at);
create index on public.cal_events (updated_at, id);
create index on public.cal_events (start_local) where not deleted;

create table public.cal_attachments (
  id uuid primary key,
  calendar_id uuid not null references public.cal_calendars on delete cascade,
  event_id uuid not null,
  path text not null check (length(path) between 20 and 100),
  file_name text not null check (length(file_name) <= 300),
  mime text not null default '' check (length(mime) <= 200),
  size bigint not null default 0,
  edited_at timestamptz not null,
  updated_at timestamptz not null default clock_timestamp(),
  deleted boolean not null default false
);
create index on public.cal_attachments (path);
create index on public.cal_attachments (calendar_id, updated_at);
create index on public.cal_attachments (updated_at, id);

create table public.cal_settings (
  id uuid primary key references auth.users on delete cascade,
  data jsonb not null default '{}' check (length(data::text) <= 50000),
  edited_at timestamptz not null,
  updated_at timestamptz not null default clock_timestamp(),
  deleted boolean not null default false
);

create table public.cal_push_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) <= 2000),
  p256dh text not null,
  auth text not null,
  lang text not null default 'de',
  created_at timestamptz not null default now()
);

-- Server side only: no policies and no grants for signed-in users.
create table public.cal_sent (key text primary key, at timestamptz not null default now());
create table cal_private.config (
  one boolean primary key default true check (one),
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  vapid jsonb
);
insert into cal_private.config default values;

-- The newest edit wins, even when an older one arrives late from a device that was offline.
create function cal_private.stamp() returns trigger language plpgsql set search_path = '' as $$
begin
  new.edited_at := least(new.edited_at, clock_timestamp());
  if tg_op = 'UPDATE' and new.edited_at < old.edited_at then return null; end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger stamp before insert or update on public.cal_calendars for each row execute function cal_private.stamp();
create trigger stamp before insert or update on public.cal_events for each row execute function cal_private.stamp();
create trigger stamp before insert or update on public.cal_attachments for each row execute function cal_private.stamp();
create trigger stamp before insert or update on public.cal_settings for each row execute function cal_private.stamp();

create function cal_private.owner_email() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.owner_email := old.owner_email;
  else new.owner_email := coalesce(auth.jwt() ->> 'email', ''); end if;
  return new;
end $$;
create trigger owner_email before insert or update on public.cal_calendars for each row execute function cal_private.owner_email();

create function cal_private.mfa() returns boolean language sql stable set search_path = '' as
$$ select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' $$;

create function cal_private.readable() returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.cal_calendars where owner = auth.uid() and cal_private.mfa()
  union all
  select calendar_id from public.cal_members where user_id = auth.uid() and cal_private.mfa()
$$;
create function cal_private.editable() returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.cal_calendars where owner = auth.uid() and cal_private.mfa()
  union all
  select calendar_id from public.cal_members where user_id = auth.uid() and role = 'editor' and cal_private.mfa()
$$;
create function cal_private.owns(c uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.cal_calendars where id = c and owner = auth.uid()) and cal_private.mfa() $$;
create function cal_private.shared_with_me(c uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.cal_members where calendar_id = c and user_id = auth.uid()) $$;
-- A file may be attached again (copying, moving) only by someone who can already read it.
create function cal_private.path_ok(p text) returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.cal_attachments where path = p)
    or exists (select 1 from public.cal_attachments where path = p and calendar_id in (select cal_private.readable()))
$$;

alter table public.cal_calendars enable row level security;
alter table public.cal_members enable row level security;
alter table public.cal_events enable row level security;
alter table public.cal_attachments enable row level security;
alter table public.cal_settings enable row level security;
alter table public.cal_push_subs enable row level security;
alter table public.cal_sent enable row level security;

create policy sel on public.cal_calendars for select to authenticated using ((select cal_private.mfa()) and (owner = (select auth.uid()) or cal_private.shared_with_me(id)));
create policy ins on public.cal_calendars for insert to authenticated with check ((select cal_private.mfa()) and owner = (select auth.uid()));
create policy upd on public.cal_calendars for update to authenticated using ((select cal_private.mfa()) and owner = (select auth.uid())) with check (owner = (select auth.uid()));

create policy sel on public.cal_members for select to authenticated using ((select cal_private.mfa()) and (user_id = (select auth.uid()) or cal_private.owns(calendar_id)));
create policy del on public.cal_members for delete to authenticated using ((select cal_private.mfa()) and (user_id = (select auth.uid()) or cal_private.owns(calendar_id)));

create policy sel on public.cal_events for select to authenticated using (calendar_id in (select cal_private.readable()));
create policy ins on public.cal_events for insert to authenticated with check (calendar_id in (select cal_private.editable()));
create policy upd on public.cal_events for update to authenticated using (calendar_id in (select cal_private.editable())) with check (calendar_id in (select cal_private.editable()));

create policy sel on public.cal_attachments for select to authenticated using (calendar_id in (select cal_private.readable()));
create policy ins on public.cal_attachments for insert to authenticated with check (calendar_id in (select cal_private.editable()) and cal_private.path_ok(path));
create policy upd on public.cal_attachments for update to authenticated using (calendar_id in (select cal_private.editable())) with check (calendar_id in (select cal_private.editable()) and cal_private.path_ok(path));

create policy own on public.cal_settings for all to authenticated using ((select cal_private.mfa()) and id = (select auth.uid())) with check ((select cal_private.mfa()) and id = (select auth.uid()));
create policy sel on public.cal_push_subs for select to authenticated using ((select cal_private.mfa()) and user_id = (select auth.uid()));
create policy del on public.cal_push_subs for delete to authenticated using ((select cal_private.mfa()) and user_id = (select auth.uid()));

-- Share a calendar with someone who already has an account.
create function public.cal_share(p_calendar uuid, p_email text, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid; e text;
begin
  if not cal_private.owns(p_calendar) then raise exception 'not_owner' using errcode = '42501'; end if;
  select id, email into u, e from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if u is null then raise exception 'user_not_found'; end if;
  if u = auth.uid() then raise exception 'self' using errcode = '22023'; end if;
  insert into public.cal_members (calendar_id, user_id, email, role) values (p_calendar, u, e, p_role)
  on conflict (calendar_id, user_id) do update set role = excluded.role;
end $$;

create function public.cal_save_push(p_endpoint text, p_p256dh text, p_auth text, p_lang text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not cal_private.mfa() then raise exception 'denied' using errcode = '42501'; end if;
  delete from public.cal_push_subs where endpoint = p_endpoint;
  insert into public.cal_push_subs (user_id, endpoint, p256dh, auth, lang) values (auth.uid(), p_endpoint, p_p256dh, p_auth, p_lang);
end $$;

create function public.cal_push_key() returns text language sql stable security definer set search_path = '' as
$$ select vapid ->> 'publicKey' from cal_private.config $$;

-- For the reminder function (service role) only.
create function public.cal_reminder_batch() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'secret', (select secret from cal_private.config),
    'vapid', (select vapid from cal_private.config),
    'subs', (select coalesce(jsonb_agg(s), '[]') from public.cal_push_subs s),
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

create function public.cal_init_vapid(p jsonb) returns jsonb language sql security definer set search_path = '' as
$$ update cal_private.config set vapid = coalesce(vapid, p) where one returning vapid $$;

create function public.cal_cleanup() returns setof text language plpgsql security definer set search_path = '' as $$
begin
  delete from public.cal_sent where at < now() - interval '2 days';
  return query
    select o.name from storage.objects o where o.bucket_id = 'cal-files' and o.created_at < now() - interval '30 days'
    and not exists (
      select 1 from public.cal_attachments a join public.cal_calendars c on c.id = a.calendar_id left join public.cal_events e on e.id = a.event_id
      where a.path = o.name and (
        (not a.deleted and not c.deleted and e.id is not null and not e.deleted)
        or greatest(a.updated_at, c.updated_at, e.updated_at) > now() - interval '30 days'))
    limit 500;
end $$;

-- Explicit grants: new Supabase projects no longer hand these out by themselves.
revoke all on public.cal_calendars, public.cal_members, public.cal_events, public.cal_attachments, public.cal_settings, public.cal_push_subs, public.cal_sent from anon, authenticated;
grant select, insert, update on public.cal_calendars, public.cal_events, public.cal_attachments, public.cal_settings to authenticated;
grant select, delete on public.cal_members, public.cal_push_subs to authenticated;
grant all on public.cal_calendars, public.cal_members, public.cal_events, public.cal_attachments, public.cal_settings, public.cal_push_subs, public.cal_sent to service_role;
revoke all on schema cal_private from public, anon;
revoke execute on all functions in schema cal_private from public, anon;
grant usage on schema cal_private to authenticated;
grant execute on all functions in schema cal_private to authenticated;
revoke execute on function public.cal_share(uuid, text, text), public.cal_save_push(text, text, text, text), public.cal_push_key(), public.cal_reminder_batch(), public.cal_init_vapid(jsonb), public.cal_cleanup() from public, anon, authenticated;
grant execute on function public.cal_share(uuid, text, text), public.cal_save_push(text, text, text, text), public.cal_push_key() to authenticated;
grant execute on function public.cal_reminder_batch(), public.cal_init_vapid(jsonb), public.cal_cleanup() to service_role;

-- Files follow the calendar they are attached to. 10 MB each, never public.
insert into storage.buckets (id, name, public, file_size_limit) values ('cal-files', 'cal-files', false, 10485760) on conflict (id) do nothing;
create policy cal_files_read on storage.objects for select to authenticated using (bucket_id = 'cal-files' and exists (
  select 1 from public.cal_attachments a where a.path = storage.objects.name and a.calendar_id in (select cal_private.readable())));
create policy cal_files_add on storage.objects for insert to authenticated with check (bucket_id = 'cal-files' and exists (
  select 1 from public.cal_attachments a where a.path = storage.objects.name and a.calendar_id in (select cal_private.editable())));

-- Live updates while the app is open.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.cal_calendars, public.cal_members, public.cal_events, public.cal_attachments, public.cal_settings;
  end if;
end $$;
