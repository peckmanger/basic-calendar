-- Calls the reminder function once a minute. Deploy the function cal-reminders first.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function cal_private.call_reminders(base text) returns void language sql security definer set search_path = '' as $$
  select net.http_post(url := base || '/functions/v1/cal-reminders', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cal-secret', (select secret from cal_private.config)),
    timeout_milliseconds := 20000)
$$;
revoke execute on function cal_private.call_reminders(text) from public, anon, authenticated;

-- Put your own project address here before running this file.
select cron.schedule('cal-reminders', '* * * * *', $$select cal_private.call_reminders('https://YOUR-PROJECT.supabase.co')$$);
