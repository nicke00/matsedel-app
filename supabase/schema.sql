-- Matsedel: databas för synk mellan enheter och hushåll.
-- Klistra in allt i Supabase → SQL Editor → Run. Går att köra flera gånger.

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Mitt hushåll',
  invite_code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  household_id uuid not null references public.households on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- Ett dokument per recept, veckoplan, inköpsmarkering m.m. Senaste skrivning vinner.
create table if not exists public.docs (
  household_id uuid not null references public.households on delete cascade,
  key text not null,
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (household_id, key)
);
create index if not exists docs_household_updated on public.docs (household_id, updated_at);

-- Serverns klocka bestämmer updated_at (används som synkmarkör)
create or replace function public.touch_doc() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before insert or update on public.docs
  for each row execute function public.touch_doc();

create or replace function public.is_member(h uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where household_id = h and user_id = auth.uid());
$$;

-- Radnivåskydd: man ser och ändrar bara sitt eget hushålls data
alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.docs enable row level security;

drop policy if exists "läsa eget hushåll" on public.households;
create policy "läsa eget hushåll" on public.households for select to authenticated using (is_member(id));
drop policy if exists "byta namn på eget hushåll" on public.households;
create policy "byta namn på eget hushåll" on public.households for update to authenticated using (is_member(id));

drop policy if exists "se medlemmar" on public.members;
create policy "se medlemmar" on public.members for select to authenticated using (is_member(household_id));
drop policy if exists "lämna hushåll" on public.members;
create policy "lämna hushåll" on public.members for delete to authenticated using (user_id = auth.uid());

drop policy if exists "hushållets dokument" on public.docs;
create policy "hushållets dokument" on public.docs for all to authenticated
  using (is_member(household_id) and (not starts_with(key, 'own:') or starts_with(key, 'own:' || auth.uid()::text || ':')))
  with check (is_member(household_id) and (not starts_with(key, 'own:') or starts_with(key, 'own:' || auth.uid()::text || ':'))); -- own: = egna listor, se vardag.sql

-- Skapa hushåll (och bli medlem)
create or replace function public.create_household(p_name text default 'Mitt hushåll')
  returns public.households language plpgsql security definer set search_path = public as $$
declare h households;
begin
  if auth.uid() is null then raise exception 'Inte inloggad'; end if;
  insert into households (name) values (coalesce(nullif(trim(p_name), ''), 'Mitt hushåll')) returning * into h;
  insert into members (household_id, user_id) values (h.id, auth.uid());
  return h;
end $$;

-- Gå med i hushåll med inbjudningskod
create or replace function public.join_household(p_code text)
  returns public.households language plpgsql security definer set search_path = public as $$
declare h households;
begin
  if auth.uid() is null then raise exception 'Inte inloggad'; end if;
  select * into h from households where invite_code = upper(trim(p_code));
  if h.id is null then raise exception 'Okänd kod'; end if;
  insert into members (household_id, user_id) values (h.id, auth.uid()) on conflict do nothing;
  return h;
end $$;

revoke execute on function public.create_household(text) from public, anon;
revoke execute on function public.join_household(text) from public, anon;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.join_household(text) to authenticated;
