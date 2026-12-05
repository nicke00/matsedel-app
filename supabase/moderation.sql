-- Matsedel: communityregler i databasen. Kör EFTER community.sql.
-- Klistra in allt i Supabase → SQL Editor → Run. Går att köra flera gånger.
-- OBS: ett ordfilter blir aldrig heltäckande. Anmälningar och spärr är huvudskyddet.

-- Ordlista (lägg till fler ord: insert into blocked_words values ('ord');)
create table if not exists public.blocked_words (word text primary key, substring_ok boolean not null default true);
alter table public.blocked_words enable row level security; -- ingen policy = bara admin i dashboarden
insert into public.blocked_words (word, substring_ok) values
  ('fuck', true), ('shit', true), ('bitch', true), ('cunt', true), ('whore', true), ('slut', true), ('porn', true),
  ('porr', true), ('knulla', true), ('fitta', true), ('jävla', true), ('javla', true), ('horunge', true), ('rape', true),
  ('våldta', true), ('valdta', true), ('pedo', true), ('nigger', true), ('nigga', true), ('faggot', true), ('fagot', true),
  ('retard', true), ('blatte', true), ('svartskalle', true), ('nazi', true), ('hitler', true), ('judejävel', true),
  ('killyourself', true), ('dödadig', true),
  ('cock', false), ('dick', false), ('hora', false), ('kuk', false), ('kys', false), ('heil', false), ('kkk', false),
  ('mongo', false), ('neger', false)
on conflict do nothing;

-- Gör om text för jämförelse: gemener, vanlig "leetspeak" till bokstäver
create or replace function public.fold_text(t text) returns text language sql immutable as $$
  select translate(lower(coalesce(t, '')), '013457@$', 'oieastas');
$$;

-- Användarnamn: inga spärrade ord, inga namn som härmar appen eller personal
create or replace function public.username_ok(u text) returns boolean language sql stable as $$
  select not exists (
    select 1 from blocked_words b
    where (b.substring_ok and position(b.word in replace(fold_text(u), '_', '')) > 0)
       or (not b.substring_ok and b.word = any (regexp_split_to_array(fold_text(u), '[_0-9]+')))
  ) and replace(fold_text(u), '_', '') !~ '(admin|moderator|support|official|officiell|matsedel|staff|system|anthropic|claude)';
$$;

-- Recepttext: spärrade ord som hela ord, inga länkar, e-post eller telefonnummer
create or replace function public.recipe_text_problem(t text) returns text language plpgsql stable as $$
declare w text := ' ' || regexp_replace(fold_text(t), '[^a-zåäö0-9 ]+', ' ', 'g') || ' ';
begin
  if t ~* '(https?://|www\.|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\m[a-z0-9-]+\.(se|com|nu|net|org|io)\M)' then
    return 'Publika recept får inte innehålla länkar eller e-postadresser';
  end if;
  if t ~ '(\+46|\m0)\s?7[0-9][\s-]?[0-9]{3}[\s-]?[0-9]{2}[\s-]?[0-9]{2}' then
    return 'Publika recept får inte innehålla telefonnummer';
  end if;
  if exists (select 1 from blocked_words b where position(' ' || b.word || ' ' in regexp_replace(w, '\s+', ' ', 'g')) > 0) then
    return 'Receptet innehåller ord som inte är tillåtna i community';
  end if;
  return null;
end $$;

-- Profiler: spärr och godkända regler
alter table public.profiles add column if not exists blocked boolean not null default false;
alter table public.profiles add column if not exists rules_accepted_at timestamptz;

create or replace function public.check_profile() returns trigger language plpgsql as $$
begin
  if not username_ok(new.username) then raise exception 'Användarnamnet är inte tillåtet'; end if;
  if tg_op = 'UPDATE' and auth.uid() is not null then new.blocked := old.blocked; end if; -- bara admin kan ändra spärr
  if tg_op = 'INSERT' and auth.uid() is not null then new.blocked := false; end if;
  return new;
end $$;
drop trigger if exists profiles_check on public.profiles;
create trigger profiles_check before insert or update on public.profiles
  for each row execute function public.check_profile();

-- Publika recept: regler, längder, inga länkar, max 10 nya per timme, spärrade får inte publicera
create or replace function public.check_public_recipe() returns trigger language plpgsql as $$
declare p profiles; problem text; txt text; src_host text;
begin
  if auth.uid() is null then return new; end if; -- admin i dashboarden
  select * into p from profiles where user_id = new.owner;
  if p.user_id is null then raise exception 'Välj ett användarnamn först'; end if;
  if p.blocked then raise exception 'Kontot är spärrat från community'; end if;
  if p.rules_accepted_at is null then raise exception 'Godkänn communityreglerna först'; end if;
  new.data := new.data - 'sourceUrl' - 'image' - 'importedFrom';
  -- Importerade recept delas bara som länk: namn, källa och egen kommentar.
  -- Ingredienser, instruktioner och bilder från källan tas aldrig emot.
  if coalesce(new.data->>'imported', '') = 'true' or new.data ? 'source' then
    new.data := jsonb_build_object('name', new.data->'name', 'kind', new.data->'kind', 'imported', true,
      'notes', left(coalesce(new.data->>'notes', ''), 500), 'source', new.data->'source');
    if coalesce(jsonb_typeof(new.data->'source'), '') <> 'object' then raise exception 'Externa recept behöver en länk till originalet'; end if;
    if jsonb_typeof(new.data->'source') = 'object' then
      if coalesce(new.data->'source'->>'url', '') !~* '^https?://[^\s]+$' or char_length(new.data->'source'->>'url') > 500 then
        raise exception 'Ogiltig källlänk';
      end if;
      -- Källans namn räknas fram från länken, så det inte kan innehålla egen text
      src_host := lower(regexp_replace(substring(new.data->'source'->>'url' from '^https?://([^/:?#]+)'), '^www\.', ''));
      new.data := jsonb_set(new.data, '{source}', jsonb_build_object('url', new.data->'source'->>'url', 'name',
        case when src_host = 'koket.se' or src_host like '%.koket.se' then 'Köket.se'
             when src_host = 'ica.se' or src_host like '%.ica.se' then 'ICA.se'
             when src_host = 'arla.se' or src_host like '%.arla.se' then 'Arla.se'
             when src_host = 'coop.se' or src_host like '%.coop.se' then 'Coop.se'
             else left(src_host, 60) end));
    else
      new.data := new.data - 'source';
    end if;
  else
    new.data := new.data - 'notes';
  end if;
  if char_length(coalesce(new.data->>'instructions', '')) > 5000 then raise exception 'Instruktionerna är för långa'; end if;
  if char_length(coalesce(new.data->>'notes', '')) > 5000 then raise exception 'Anteckningarna är för långa'; end if;
  if jsonb_array_length(coalesce(new.data->'ingredients', '[]'::jsonb)) > 60 then raise exception 'För många ingredienser'; end if;
  select new.name || ' ' || coalesce(new.data->>'instructions', '') || ' ' || coalesce(new.data->>'notes', '') || ' ' ||
         coalesce((select string_agg(x->>'name', ' ') from jsonb_array_elements(coalesce(new.data->'ingredients', '[]'::jsonb)) x), '')
    into txt;
  problem := recipe_text_problem(txt);
  if problem is not null then raise exception '%', problem; end if;
  if tg_op = 'INSERT' and (select count(*) from public_recipes where owner = new.owner and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Du har publicerat många recept den senaste timmen. Försök igen senare.';
  end if;
  return new;
end $$;
drop trigger if exists public_recipes_check on public.public_recipes;
create trigger public_recipes_check before insert or update of name, kind, protein, data, local_id, owner on public.public_recipes
  for each row execute function public.check_public_recipe();

-- Recept från spärrade användare visas inte
drop policy if exists "läsa publika recept" on public.public_recipes;
create policy "läsa publika recept" on public.public_recipes for select to authenticated
  using (owner = auth.uid() or (not hidden and not exists (select 1 from profiles p where p.user_id = owner and p.blocked)));

-- Anmälningar med kategori
alter table public.reports add column if not exists category text not null default 'annat';
alter table public.reports drop constraint if exists reports_category_check;
alter table public.reports add constraint reports_category_check check (category in ('kränkande', 'spam', 'personuppgifter', 'annat'));

-- ============================================================
-- ADMIN (kör i SQL Editor när det behövs):
--   Se anmälningar:     select r.created_at, r.category, r.reason, p.name, pr.username
--                       from reports r join public_recipes p on p.id = r.recipe_id join profiles pr on pr.user_id = p.owner
--                       order by r.created_at desc;
--   Spärra användare:   update profiles set blocked = true where username = 'namnet';
--   Häva spärr:         update profiles set blocked = false where username = 'namnet';
--   Ta bort ett recept: delete from public_recipes where id = 'recept-id';
--   Visa dolt recept:   update public_recipes set hidden = false where id = 'recept-id';
-- ============================================================
