create table public.sport_sessions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 performed_on date not null,
 sport text not null check (sport in ('strength','run','cycling','swimming','other')),
 other_sport text check (other_sport is null or (sport = 'other' and char_length(btrim(other_sport)) between 1 and 60)),
 duration_minutes integer not null check (duration_minutes between 1 and 1440),
 distance_km numeric(9,3) check (distance_km is null or (sport in ('run','cycling') and distance_km > 0 and distance_km <= 10000)),
 strava_activity_id text check (strava_activity_id is null or strava_activity_id ~ '^[0-9]{1,30}$'),
 created_at timestamptz not null default now(),
 unique (user_id, strava_activity_id)
);
create index sport_sessions_user_date_idx on public.sport_sessions (user_id, performed_on desc, created_at desc);
alter table public.sport_sessions enable row level security;
revoke all on public.sport_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.sport_sessions to authenticated;
grant all on public.sport_sessions to service_role;
create policy sport_sessions_select_own on public.sport_sessions for select to authenticated using ((select auth.uid()) = user_id);
create policy sport_sessions_insert_own on public.sport_sessions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy sport_sessions_update_own on public.sport_sessions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy sport_sessions_delete_own on public.sport_sessions for delete to authenticated using ((select auth.uid()) = user_id);
