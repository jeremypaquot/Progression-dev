-- Tokens and OAuth state are only accessible by the server, never by app users.
create table public.strava_connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 athlete_id bigint not null,
 access_token text not null,
 refresh_token text not null,
 expires_at bigint not null,
 lock_id uuid,
 lock_until timestamptz not null default '1970-01-01T00:00:00Z'
);
alter table public.strava_connections enable row level security;
revoke all on public.strava_connections from public, anon, authenticated;
grant all on public.strava_connections to service_role;
create table public.strava_oauth_states (
 state_hash text primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null
);
alter table public.strava_oauth_states enable row level security;
revoke all on public.strava_oauth_states from public, anon, authenticated;
grant all on public.strava_oauth_states to service_role;
