-- Keep imported elapsed seconds accurate while the form accepts whole minutes.
alter table public.sport_sessions alter column duration_minutes type numeric(12,6) using duration_minutes::numeric(12,6);
