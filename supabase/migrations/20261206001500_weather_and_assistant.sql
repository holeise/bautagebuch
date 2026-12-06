begin;
create table public.project_weather_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  latitude numeric(8,5) not null check (latitude between -90 and 90),
  longitude numeric(8,5) not null check (longitude between -180 and 180),
  provider_enabled boolean not null default false
);
create table public.day_weather (
  project_id uuid not null,
  day_id uuid not null,
  weather_date date not null,
  source text not null check (source in ('manual','open-meteo-archive','open-meteo-forecast')),
  condition text not null check (char_length(btrim(condition)) between 1 and 120),
  temperature numeric(5,1) check (temperature between -100 and 100),
  precipitation numeric(7,1) check (precipitation between 0 and 9999),
  wind_speed numeric(6,1) check (wind_speed between 0 and 999),
  updated_at timestamptz not null default now(),
  primary key (project_id, day_id),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete cascade
);
alter table public.project_weather_settings enable row level security;
alter table public.day_weather enable row level security;
revoke all on public.project_weather_settings, public.day_weather from public, anon, authenticated;
grant select on public.project_weather_settings, public.day_weather to authenticated;
grant insert (project_id, latitude, longitude, provider_enabled), update (latitude, longitude, provider_enabled)
  on public.project_weather_settings to authenticated;
create policy weather_settings_admin on public.project_weather_settings to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy day_weather_admin on public.day_weather for select to authenticated using (public.is_project_admin(project_id));

create function public.save_day_weather(
  p_project uuid, p_day uuid, p_version integer, p_condition text, p_temperature numeric, p_precipitation numeric, p_wind numeric, p_source text, p_summary text
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  target date;
begin
  if not public.is_project_admin(p_project) then return false; end if;
  update public.journal_days set weather = p_summary where project_id = p_project and id = p_day and version = p_version returning day_date into target;
  if not found then return false; end if;
  insert into public.day_weather(project_id, day_id, weather_date, source, condition, temperature, precipitation, wind_speed)
    values (p_project, p_day, target, p_source, p_condition, p_temperature, p_precipitation, p_wind)
  on conflict (project_id, day_id) do update set weather_date = excluded.weather_date,
    source = excluded.source, condition = excluded.condition, temperature = excluded.temperature, precipitation = excluded.precipitation,
    wind_speed = excluded.wind_speed, updated_at = now();
  return true;
end;
$$;
revoke all on function public.save_day_weather(uuid,uuid,integer,text,numeric,numeric,numeric,text,text) from public, anon, authenticated;
grant execute on function public.save_day_weather(uuid,uuid,integer,text,numeric,numeric,numeric,text,text) to authenticated;

create table public.assistant_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index assistant_requests_window_idx on public.assistant_requests(project_id, created_at);
alter table public.assistant_requests enable row level security;
revoke all on public.assistant_requests from public, anon, authenticated;

create function public.reserve_assistant_request(p_project uuid, p_limit integer)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_project_admin(p_project) or p_limit is null or p_limit < 1 or p_limit > 20 then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project::text, 810));
  delete from public.assistant_requests where project_id = p_project and created_at < now() - interval '24 hours';
  if (select count(*) from public.assistant_requests where project_id = p_project) >= p_limit
     or exists (select 1 from public.assistant_requests where project_id = p_project and created_at > now() - interval '15 seconds')
  then return false; end if;
  insert into public.assistant_requests(project_id) values (p_project);
  return true;
end;
$$;
revoke all on function public.reserve_assistant_request(uuid,integer) from public, anon, authenticated;
grant execute on function public.reserve_assistant_request(uuid,integer) to authenticated;
commit;
