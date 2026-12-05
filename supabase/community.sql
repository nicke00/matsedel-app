-- Matsedel: community-recept. Klistra in allt i Supabase → SQL Editor → Run.
-- Kräver att schema.sql redan är körd. Går att köra flera gånger.

-- Användarnamn (visas vid publika recept). Ingen e-post eller annan privat data.
create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  default_public boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "läsa profiler" on public.profiles;
create policy "läsa profiler" on public.profiles for select to authenticated using (true);
drop policy if exists "skapa egen profil" on public.profiles;
create policy "skapa egen profil" on public.profiles for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "ändra egen profil" on public.profiles;
create policy "ändra egen profil" on public.profiles for update to authenticated using (user_id = auth.uid());

-- Publika recept: en kopia av receptet (utan bild, hushåll eller e-post)
create table if not exists public.public_recipes (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  local_id text not null,
  name text not null check (char_length(name) between 1 and 120),
  kind text not null default 'mat' check (kind in ('mat', 'bak')),
  protein text not null default '',
  data jsonb not null check (pg_column_size(data) < 20000),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, local_id)
);
create index if not exists public_recipes_list on public.public_recipes (hidden, kind, created_at desc);

create or replace function public.touch_public_recipe() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and auth.uid() = old.owner then new.hidden := old.hidden; end if; -- ägaren kan inte själv avdölja
  if tg_op = 'INSERT' and (select count(*) from public_recipes where owner = new.owner) >= 200 then
    raise exception 'Max 200 publika recept per användare';
  end if;
  return new;
end $$;
drop trigger if exists public_recipes_touch on public.public_recipes;
create trigger public_recipes_touch before insert or update on public.public_recipes
  for each row execute function public.touch_public_recipe();

alter table public.public_recipes enable row level security;
drop policy if exists "läsa publika recept" on public.public_recipes;
create policy "läsa publika recept" on public.public_recipes for select to authenticated
  using (not hidden or owner = auth.uid());
drop policy if exists "publicera eget" on public.public_recipes;
create policy "publicera eget" on public.public_recipes for insert to authenticated with check (owner = auth.uid());
drop policy if exists "ändra eget" on public.public_recipes;
create policy "ändra eget" on public.public_recipes for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "ta bort eget" on public.public_recipes;
create policy "ta bort eget" on public.public_recipes for delete to authenticated using (owner = auth.uid());

-- Anmälningar. Tre anmälningar från olika användare döljer receptet automatiskt.
-- Se anmälningar i Table Editor → reports. Avdölj: update public_recipes set hidden = false where id = '...';
create table if not exists public.reports (
  id bigint generated always as identity primary key,
  recipe_id uuid not null references public.public_recipes on delete cascade,
  reporter uuid not null default auth.uid() references auth.users on delete cascade,
  reason text check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  unique (recipe_id, reporter)
);
alter table public.reports enable row level security;
drop policy if exists "anmäla" on public.reports;
create policy "anmäla" on public.reports for insert to authenticated with check (reporter = auth.uid());

create or replace function public.hide_reported() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from reports where recipe_id = new.recipe_id) >= 3 then
    update public_recipes set hidden = true where id = new.recipe_id;
  end if;
  return new;
end $$;
drop trigger if exists reports_hide on public.reports;
create trigger reports_hide after insert on public.reports
  for each row execute function public.hide_reported();
