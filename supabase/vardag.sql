-- Vardag: egna listor ("Bara jag") och listor som delas med länk.
-- Klistra in allt i Supabase → SQL Editor → Run. Kräver schema.sql. Går att köra flera gånger.
-- Ändrar eller tar inte bort några befintliga recept, veckor eller inköp.

-- 1) Egna listor ligger i samma dokumenttabell med nyckeln own:<användar-id>:… och syns bara för ägaren.
--    Samma regel finns i schema.sql, så att den inte försvinner om den filen körs igen.
drop policy if exists "hushållets dokument" on public.docs;
create policy "hushållets dokument" on public.docs for all to authenticated
  using (is_member(household_id) and (not starts_with(key, 'own:') or starts_with(key, 'own:' || auth.uid()::text || ':')))
  with check (is_member(household_id) and (not starts_with(key, 'own:') or starts_with(key, 'own:' || auth.uid()::text || ':')));

-- 2) Länkar till delade listor. Tabellen nås bara via funktionerna nedan.
create table if not exists public.list_links (
  token text primary key default replace(gen_random_uuid()::text, '-', ''),
  household_id uuid not null references public.households on delete cascade,
  list_id text not null,
  can_edit boolean not null default true,
  created_by uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  unique (household_id, list_id)
);
alter table public.list_links enable row level security;
revoke all on public.list_links from public, anon, authenticated;

-- Var en lista ligger: '' om hushållet äger den, own:<id>: om den är privat. Null om den inte finns.
create or replace function public.list_prefix(p_household uuid, p_list text, p_user uuid) returns text
  language sql stable security definer set search_path = public as $$
  select x.prefix from (values (1, ''), (2, 'own:' || p_user::text || ':')) as x(n, prefix)
  where exists (select 1 from docs d where d.household_id = p_household and d.key = x.prefix || 'list:' || p_list and not d.deleted)
  order by x.n limit 1;
$$;

-- Appen frågar om den här filen är körd innan den skickar upp egna listor
create or replace function public.vardag_ready() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'docs' and qual like '%own:%')
     and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'docs' and coalesce(qual, '') not like '%own:%');
$$;

-- Skapa länken, eller ändra vad mottagaren får göra
create or replace function public.create_list_link(p_household uuid, p_list text, p_edit boolean default true) returns json
  language plpgsql security definer set search_path = public as $$
declare l list_links;
begin
  if auth.uid() is null or not is_member(p_household) then raise exception 'Inte inloggad'; end if;
  if list_prefix(p_household, p_list, auth.uid()) is null then raise exception 'Listan finns inte i molnet än'; end if;
  -- en gammal länk från någon som lämnat hushållet ersätts
  delete from list_links k where k.household_id = p_household and k.list_id = p_list
    and not exists (select 1 from members m where m.household_id = p_household and m.user_id = k.created_by);
  insert into list_links (household_id, list_id, can_edit, created_by)
    values (p_household, p_list, coalesce(p_edit, true), auth.uid())
    on conflict (household_id, list_id) do update set can_edit = excluded.can_edit
    returning * into l;
  return json_build_object('token', l.token, 'edit', l.can_edit);
end $$;

create or replace function public.delete_list_link(p_household uuid, p_list text) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_member(p_household) then raise exception 'Inte inloggad'; end if;
  delete from list_links where household_id = p_household and list_id = p_list;
end $$;

-- Hämta listan bakom en länk. Fungerar utan konto. Null = länken gäller inte längre.
create or replace function public.shared_list(p_token text) returns json
  language plpgsql stable security definer set search_path = public as $$
declare l list_links; pre text;
begin
  select * into l from list_links k where k.token = p_token
    and exists (select 1 from members m where m.household_id = k.household_id and m.user_id = k.created_by);
  if l.token is null then return null; end if;
  pre := list_prefix(l.household_id, l.list_id, l.created_by);
  if pre is null then return null; end if;
  return json_build_object(
    'edit', l.can_edit,
    'list', (select json_build_object('id', l.list_id, 'name', d.data->>'name', 'color', d.data->'color', 'icon', d.data->>'icon')
             from docs d where d.household_id = l.household_id and d.key = pre || 'list:' || l.list_id),
    'items', (select coalesce(json_agg(json_build_object('id', d.data->>'id', 'name', d.data->>'name', 'done', coalesce(d.data->'done', 'false'::jsonb),
                'made', d.data->'made', 'updatedAt', d.data->'updatedAt')), '[]'::json)
             from docs d where d.household_id = l.household_id and starts_with(d.key, pre || 'item:') and not d.deleted and d.data->>'list' = l.list_id));
end $$;

-- Bocka av eller lägga till via länken. Namn kan inte ändras och inget kan tas bort.
create or replace function public.shared_list_put(p_token text, p_items jsonb) returns json
  language plpgsql security definer set search_path = public as $$
declare l list_links; pre text; it jsonb; cur docs; k text; n int; ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  select * into l from list_links x where x.token = p_token
    and exists (select 1 from members m where m.household_id = x.household_id and m.user_id = x.created_by);
  if l.token is null then return null; end if;
  if not l.can_edit then raise exception 'Listan går bara att läsa'; end if;
  pre := list_prefix(l.household_id, l.list_id, l.created_by);
  if pre is null then return null; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 100 then raise exception 'Felaktiga rader'; end if;
  select count(*) into n from docs d where d.household_id = l.household_id and starts_with(d.key, pre || 'item:') and d.data->>'list' = l.list_id;
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it->>'id', '') !~ '^[a-z0-9]{6,40}$' then raise exception 'Felaktiga rader'; end if;
    k := pre || 'item:' || (it->>'id');
    select * into cur from docs d where d.household_id = l.household_id and d.key = k for update;
    if cur.key is null then
      if length(trim(coalesce(it->>'name', ''))) = 0 then continue; end if;
      n := n + 1;
      if n > 500 then raise exception 'Listan är full'; end if;
      insert into docs (household_id, key, data) values (l.household_id, k, jsonb_build_object(
        'id', it->>'id', 'list', l.list_id, 'name', left(trim(it->>'name'), 200), 'done', coalesce(it->>'done', '') = 'true', 'made', ms, 'updatedAt', ms));
      ms := ms + 1;
    elsif not cur.deleted and cur.data->>'list' = l.list_id then
      update docs d set data = cur.data || jsonb_build_object('done', coalesce(it->>'done', '') = 'true', 'updatedAt', ms)
        where d.household_id = l.household_id and d.key = k;
    end if;
  end loop;
  return shared_list(p_token);
end $$;

revoke execute on function public.list_prefix(uuid, text, uuid) from public, anon, authenticated;
revoke execute on function public.vardag_ready() from public, anon;
revoke execute on function public.create_list_link(uuid, text, boolean) from public, anon;
revoke execute on function public.delete_list_link(uuid, text) from public, anon;
grant execute on function public.vardag_ready() to authenticated;
grant execute on function public.create_list_link(uuid, text, boolean) to authenticated;
grant execute on function public.delete_list_link(uuid, text) to authenticated;
grant execute on function public.shared_list(text) to anon, authenticated;
grant execute on function public.shared_list_put(text, jsonb) to anon, authenticated;

-- Låt API:t se de nya funktionerna direkt
notify pgrst, 'reload schema';
