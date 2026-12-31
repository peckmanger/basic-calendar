-- What an event knows about a flight, or about the trip between two flights. Can be run more than once.
alter table public.cal_events add column if not exists flight jsonb check (jsonb_typeof(flight) = 'object' and length(flight::text) <= 4000);
