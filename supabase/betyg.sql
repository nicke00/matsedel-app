-- Matsedel: betyg (0–5 stjärnor) och kommentarer i community.
-- Körordning i Supabase → SQL Editor: schema.sql, community.sql, moderation.sql, betyg.sql.
-- Går att köra flera gånger.

-- Snittbetyg och antal betyg på varje publikt recept (räknas av databasen, inte av appen)
alter table public.public_recipes add column if not exists rating_avg numeric(3, 2);
alter table public.public_recipes add column if not exists rating_count int not null default 0;
create index if not exists public_recipes_rating on public.public_recipes (hidden, rating_avg desc nulls last);

-- Ägaren kan inte själv ändra dold-flaggan eller betygen på sitt recept
create or replace function public.touch_public_recipe() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and coalesce(current_setting('matsedel.recalc', true), '') = '1' then return new; end if;
  new.updated_at := now();
  if tg_op = 'UPDATE' and auth.uid() = old.owner then
    new.hidden := old.hidden; new.rating_avg := old.rating_avg; new.rating_count := old.rating_count;
  end if;
  if tg_op = 'INSERT' and auth.uid() is not null then new.rating_avg := null; new.rating_count := 0; end if;
  if tg_op = 'INSERT' and (select count(*) from public_recipes where owner = new.owner) >= 200 then
    raise exception 'Max 200 publika recept per användare';
  end if;
  return new;
end $$;

create table if not exists public.ratings (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.public_recipes on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  stars smallint not null check (stars between 0 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (recipe_id, user_id)
);
alter table public.ratings enable row level security;
drop policy if exists "läsa betyg" on public.ratings;
create policy "läsa betyg" on public.ratings for select to authenticated
  using (user_id = auth.uid() or (not hidden and not exists (select 1 from profiles p where p.user_id = ratings.user_id and p.blocked)));
drop policy if exists "betygsätta" on public.ratings;
create policy "betygsätta" on public.ratings for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "ändra eget betyg" on public.ratings;
create policy "ändra eget betyg" on public.ratings for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "ta bort betyg" on public.ratings;
create policy "ta bort betyg" on public.ratings for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public_recipes r where r.id = recipe_id and r.owner = auth.uid()));

-- Kontroller: konto, regler, ordfilter, inga länkar, inte sitt eget recept, max 30 nya betyg per timme
create or replace function public.check_rating() returns trigger language plpgsql as $$
declare p profiles; problem text;
begin
  if auth.uid() is null then return new; end if; -- admin i dashboarden
  if tg_op = 'INSERT' then new.hidden := false;
  elsif auth.uid() = old.user_id then
    new.hidden := old.hidden; new.recipe_id := old.recipe_id; new.user_id := old.user_id;
  end if;
  if tg_op = 'UPDATE' and new.stars = old.stars and new.comment = old.comment then return new; end if;
  select * into p from profiles where user_id = new.user_id;
  if p.user_id is null then raise exception 'Välj ett användarnamn först'; end if;
  if p.blocked then raise exception 'Kontot är spärrat från community'; end if;
  if p.rules_accepted_at is null then raise exception 'Godkänn communityreglerna först'; end if;
  if exists (select 1 from public_recipes r where r.id = new.recipe_id and r.owner = new.user_id) then
    raise exception 'Du kan inte betygsätta ditt eget recept';
  end if;
  new.comment := btrim(new.comment);
  if new.comment <> '' then
    problem := recipe_text_problem(new.comment);
    if problem is not null then raise exception '%', replace(problem, 'Publika recept', 'Kommentarer'); end if;
  end if;
  new.updated_at := now();
  if tg_op = 'INSERT' and (select count(*) from ratings where user_id = new.user_id and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Du har betygsatt många recept den senaste timmen. Försök igen senare.';
  end if;
  return new;
end $$;
drop trigger if exists ratings_check on public.ratings;
create trigger ratings_check before insert or update on public.ratings
  for each row execute function public.check_rating();

-- Räkna om snittet när betyg läggs till, ändras, döljs eller tas bort
create or replace function public.recalc_rating() returns trigger
  language plpgsql security definer set search_path = public as $$
declare rid uuid := coalesce(new.recipe_id, old.recipe_id);
begin
  perform set_config('matsedel.recalc', '1', true);
  update public_recipes set
    rating_avg = (select round(avg(stars), 2) from ratings where recipe_id = rid and not hidden),
    rating_count = (select count(*) from ratings where recipe_id = rid and not hidden)
  where id = rid;
  perform set_config('matsedel.recalc', '', true);
  return null;
end $$;
drop trigger if exists ratings_recalc on public.ratings;
create trigger ratings_recalc after insert or update or delete on public.ratings
  for each row execute function public.recalc_rating();

-- Anmälan av kommentarer. Tre anmälningar från olika användare döljer kommentaren.
create table if not exists public.rating_reports (
  id bigint generated always as identity primary key,
  rating_id uuid not null references public.ratings on delete cascade,
  reporter uuid not null default auth.uid() references auth.users on delete cascade,
  category text not null default 'annat' check (category in ('kränkande', 'spam', 'personuppgifter', 'annat')),
  created_at timestamptz not null default now(),
  unique (rating_id, reporter)
);
alter table public.rating_reports enable row level security;
drop policy if exists "anmäla kommentar" on public.rating_reports;
create policy "anmäla kommentar" on public.rating_reports for insert to authenticated with check (reporter = auth.uid());

create or replace function public.hide_reported_rating() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from rating_reports where rating_id = new.rating_id) >= 3 then
    update ratings set hidden = true where id = new.rating_id;
  end if;
  return new;
end $$;
drop trigger if exists rating_reports_hide on public.rating_reports;
create trigger rating_reports_hide after insert on public.rating_reports
  for each row execute function public.hide_reported_rating();

-- ============================================================
-- ADMIN (kör i SQL Editor när det behövs):
--   Anmälda kommentarer: select rr.created_at, rr.category, r.comment, p.username
--                        from rating_reports rr join ratings r on r.id = rr.rating_id join profiles p on p.user_id = r.user_id
--                        order by rr.created_at desc;
--   Ta bort kommentar:   delete from ratings where id = 'betyg-id';
--   Visa dold kommentar: update ratings set hidden = false where id = 'betyg-id';
-- ============================================================
