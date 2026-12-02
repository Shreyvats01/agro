-- ============================================================================
-- Hill Farms & Wildlife Survey — Supabase database setup
-- Run this whole file once in Supabase → SQL Editor → New query → Run.
-- It is safe to run again; it won't delete existing responses.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Responses table
--    Key answers get their own columns for easy filtering in the Table Editor.
--    Every answer (including the ones above) is also kept in `answers` (JSON).
-- ---------------------------------------------------------------------------
create table if not exists public.survey_responses (
  id                    uuid primary key default gen_random_uuid(),
  created_at            timestamptz not null default now(),
  ref_code              text not null unique,
  survey_version        text,

  filled_by             text,
  interviewer_name      text,
  respondent_name       text,
  age_group             text,
  gender                text,
  occupation            text,

  village               text,
  district              text,
  state                 text,
  altitude_band         text,
  latitude              double precision,
  longitude             double precision,
  location_accuracy_m   double precision,

  land_size             text,
  cultivated_change     text,
  crop_damage_frequency text,
  crop_loss_band        text,
  animals               text[],
  springs_trend         text,
  solutions             text[],

  answers               jsonb not null,
  meta                  jsonb not null default '{}'::jsonb,

  constraint ref_code_format  check (ref_code ~ '^HF-[A-Z0-9]{6}$'),
  constraint answers_is_obj   check (jsonb_typeof(answers) = 'object'),
  constraint answers_size     check (pg_column_size(answers) < 32000),
  constraint meta_size        check (pg_column_size(meta) < 4000),
  constraint lat_range        check (latitude  is null or latitude  between -90  and 90),
  constraint lng_range        check (longitude is null or longitude between -180 and 180),
  constraint text_lengths     check (
    coalesce(length(respondent_name), 0)  <= 120 and
    coalesce(length(interviewer_name), 0) <= 120 and
    coalesce(length(village), 0)          <= 120 and
    coalesce(length(district), 0)         <= 120 and
    coalesce(length(state), 0)            <= 120
  )
);

create index if not exists survey_responses_created_at_idx on public.survey_responses (created_at desc);
create index if not exists survey_responses_district_idx   on public.survey_responses (district);

-- ---------------------------------------------------------------------------
-- 2. Who can read the responses
--    Add the email of every teacher / team member who should see the dashboard.
--    They also need a Supabase Auth user (Authentication → Users → Add user).
-- ---------------------------------------------------------------------------
create table if not exists public.survey_admins (
  email text primary key
);
alter table public.survey_admins enable row level security;
-- No policies on survey_admins: it cannot be read or changed through the public API.

create or replace function public.is_survey_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.survey_admins a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.is_survey_admin() from public;
grant execute on function public.is_survey_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Row Level Security
--    Visitors (anon) may only INSERT. Only admins may SELECT or DELETE.
--    Nobody can UPDATE through the API, so submitted answers can't be altered.
-- ---------------------------------------------------------------------------
alter table public.survey_responses enable row level security;

revoke all on public.survey_responses from anon, authenticated;
grant insert on public.survey_responses to anon, authenticated;
grant select, delete on public.survey_responses to authenticated;

drop policy if exists "Anyone can submit a response" on public.survey_responses;
create policy "Anyone can submit a response"
  on public.survey_responses
  for insert
  to anon, authenticated
  with check (
    char_length(ref_code) = 9 and jsonb_typeof(answers) = 'object'
  );

drop policy if exists "Admins can read responses" on public.survey_responses;
create policy "Admins can read responses"
  on public.survey_responses
  for select
  to authenticated
  using (public.is_survey_admin());

drop policy if exists "Admins can delete responses" on public.survey_responses;
create policy "Admins can delete responses"
  on public.survey_responses
  for delete
  to authenticated
  using (public.is_survey_admin());

-- Always stamp the server time, whatever the browser sends.
create or replace function public.survey_set_created_at()
returns trigger language plpgsql as $$
begin
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists survey_set_created_at on public.survey_responses;
create trigger survey_set_created_at
  before insert on public.survey_responses
  for each row execute function public.survey_set_created_at();

-- ---------------------------------------------------------------------------
-- 4. Live updates on the dashboard (new responses appear without refreshing)
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'survey_responses'
  ) then
    alter publication supabase_realtime add table public.survey_responses;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Add your dashboard users here (edit the email, then run this line)
-- ---------------------------------------------------------------------------
-- insert into public.survey_admins (email) values ('teacher@example.com') on conflict do nothing;
