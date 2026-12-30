-- Accounts and shared answers. Reading stays public. Members write only through
-- the functions below. Who gave which answer is never public, because that would
-- show who was where.

create table public.members (
  id uuid primary key references auth.users (id) on delete cascade,
  -- The date of the terms this person agreed to.
  terms date not null,
  joined_at timestamptz not null default now(),
  blocked boolean not null default false
);

-- What each member last said about each question. place_answers holds the result
-- everyone sees. Deleting an account unlinks its rows and keeps the answers.
create table public.contributions (
  id bigint generated always as identity primary key,
  member_id uuid references public.members (id) on delete set null,
  place_id text not null references public.places (id) on delete cascade,
  -- A rubric key, or "notes".
  question text not null,
  answer text,
  capacity integer,
  note text,
  checked_on date not null,
  updated_at timestamptz not null default now(),
  unique (member_id, place_id, question),
  check (num_nonnulls(answer, capacity, note) = 1),
  check ((question = 'notes') = (note is not null))
);
create index contributions_place on public.contributions (place_id, question);

-- Who added a place, so only they can change its description.
create table public.place_creators (
  place_id text primary key references public.places (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index place_creators_member on public.place_creators (member_id);

-- The rest of the form for a place that a member added: description, categories,
-- links and hours.
alter table public.places add column details jsonb;

alter table public.members enable row level security;
alter table public.contributions enable row level security;
alter table public.place_creators enable row level security;
-- No policies: only the functions here and the service role reach these tables.
revoke all on public.members, public.contributions, public.place_creators from anon, authenticated;

-- Kept outside the public API.
create schema private;
revoke all on schema private from public;

create function private.member() returns uuid
language plpgsql stable set search_path = ''
as $$
declare me public.members;
begin
  select * into me from public.members where id = auth.uid();
  if me.id is null then raise exception 'sign_in'; end if;
  if me.blocked then raise exception 'blocked'; end if;
  return me.id;
end
$$;

-- Show the newest answer. "Unsure" never replaces something a person knew.
create function private.refresh_question(place text, wanted text) returns void
language plpgsql set search_path = ''
as $$
declare best public.contributions;
begin
  select * into best from public.contributions c
  where c.place_id = place and c.question = wanted
  order by c.answer is not distinct from 'unsure', c.checked_on desc, c.updated_at desc, c.id desc limit 1;
  if wanted = 'notes' then
    update public.places set notes = best.note where id = place;
  elsif best.id is null then
    delete from public.place_answers a where a.place_id = place and a.question = wanted;
  else
    insert into public.place_answers (place_id, question, answer, capacity, checked_on)
    values (place, wanted, best.answer, best.capacity, best.checked_on)
    on conflict (place_id, question) do update
      set answer = excluded.answer, capacity = excluded.capacity, checked_on = excluded.checked_on;
  end if;
end
$$;

-- A public-map place with nothing left about it goes back to being unknown.
create function private.tidy_place(place text) returns void
language sql set search_path = ''
as $$
  delete from public.places p where p.id = place and p.map_place_id is not null and p.notes is null
    and not exists (select from public.place_answers a where a.place_id = p.id)
    and not exists (select from public.contributions c where c.place_id = p.id)
$$;

create function private.short(value jsonb, key text, most integer) returns text
language plpgsql immutable set search_path = ''
as $$
declare given text := nullif(trim(value ->> key), '');
begin
  if length(given) > most then raise exception 'too_long'; end if;
  return given;
end
$$;

-- Everything people have shared, for one place or for all of them.
create function public.shared_places(only_place text default null) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'type', c.type, 'icon', c.icon, 'address', c.address, 'town', c.town, 'state', c.state,
    'lon', extensions.st_x(c.location), 'lat', extensions.st_y(c.location),
    'notes', c.notes, 'details', p.details, 'checks', public.place_checks(c.id))), '[]')
  from public.community_places c join public.places p on p.id = c.id
  where only_place is null or c.id = only_place
$$;

create function public.join_place_compass(terms date) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'sign_in'; end if;
  insert into public.members (id, terms) values (auth.uid(), join_place_compass.terms)
  on conflict (id) do update set terms = greatest(public.members.terms, excluded.terms);
end
$$;

-- Share answers about a place, and the place itself if it is new.
--   answers: {"step_free_entrance": {"answer": "yes", "on": "2026-12-30"}, "venue_capacity": {"capacity": 80, "on": …},
--             "notes": {"note": "…", "on": …}, "stair_free_internal": null}   (null takes back this member's own answer)
--   about:   the form's description of a place that a member adds, or null for a place from public maps
create function public.share_place(place text, answers jsonb, about jsonb default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := private.member();
  spot extensions.geometry;
  near record;
  kinds text[];
  item text;
  given jsonb;
  checked date;
begin
  if jsonb_typeof(answers) is distinct from 'object' or (select count(*) from jsonb_object_keys(answers)) > 60 then raise exception 'not_valid'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(place, 1));
  if (select count(distinct c.place_id) from public.contributions c
      where c.member_id = me and c.updated_at > now() - interval '1 day' and c.place_id <> place) >= 100 then raise exception 'too_many'; end if;

  if place ~ '^pc-[0-9a-f]{8}$' then
    if about is not null then
      if exists (select from public.places p where p.id = place)
        and not exists (select from public.place_creators c where c.place_id = place and c.member_id = me) then raise exception 'not_yours'; end if;
      select array_agg(trim(value)) into kinds from jsonb_array_elements_text(about -> 'categories');
      if kinds is null or cardinality(kinds) > 12 or exists (select from unnest(kinds) k where k = '' or length(k) > 40) then raise exception 'not_valid'; end if;
      spot := extensions.st_setsrid(extensions.st_makepoint((about ->> 'lon')::float8, (about ->> 'lat')::float8), 4326);
      -- The closest listed place tells which state this is, and that it is in New England.
      select m.state, extensions.st_distancesphere(m.location, spot) as away into near from public.map_places m
        where m.gone_on is null order by m.location operator(extensions.<->) spot limit 1;
      if near.away is null or near.away > 20000 then raise exception 'outside'; end if;
      if pg_column_size(about) > 20000 then raise exception 'too_long'; end if;
      if private.short(about, 'name', 120) is null or private.short(about, 'address', 200) is null
        or private.short(about, 'description', 2000) is null then raise exception 'not_valid'; end if;
      if not exists (select from public.places p where p.id = place)
        and (select count(*) from public.place_creators c where c.member_id = me and c.created_at > now() - interval '1 day') >= 20 then raise exception 'too_many'; end if;
      insert into public.places (id, name, type, icon, address, town, state, location, details)
      values (place, private.short(about, 'name', 120), array_to_string(kinds, ', '), about ->> 'icon', private.short(about, 'address', 200), '', near.state, spot,
        jsonb_strip_nulls(jsonb_build_object(
          'description', private.short(about, 'description', 2000), 'categories', to_jsonb(kinds),
          'website', private.short(about, 'website', 500), 'phone', private.short(about, 'phone', 40),
          'social', about -> 'social', 'hours', about -> 'hours', 'alwaysOpen', about -> 'alwaysOpen')))
      on conflict (id) do update set name = excluded.name, type = excluded.type, icon = excluded.icon, address = excluded.address,
        state = excluded.state, location = excluded.location, details = excluded.details;
      insert into public.place_creators (place_id, member_id) values (place, me) on conflict do nothing;
    elsif not exists (select from public.places p where p.id = place) then raise exception 'no_place';
    end if;
  else
    -- Only the id, so nothing from the public-map list is copied.
    insert into public.places (id, map_place_id) select m.id, m.id from public.map_places m where m.id = place on conflict do nothing;
    if not exists (select from public.places p where p.id = place) then raise exception 'no_place'; end if;
  end if;

  for item, given in select * from jsonb_each(answers) loop
    if item <> 'notes' and not exists (select from public.rubric_questions q where q.key = item) then raise exception 'not_valid'; end if;
    if given = 'null' then
      delete from public.contributions c where c.member_id = me and c.place_id = place and c.question = item;
    else
      checked := (given ->> 'on')::date;
      -- A day of room, because the database's day can differ from the person's.
      if checked is null or checked > current_date + 1 or checked < date '2000-01-01' then raise exception 'not_valid'; end if;
      insert into public.contributions (member_id, place_id, question, answer, capacity, note, checked_on)
      values (me, place, item, given ->> 'answer', (given ->> 'capacity')::integer, private.short(given, 'note', 2000), checked)
      on conflict (member_id, place_id, question) do update
        set answer = excluded.answer, capacity = excluded.capacity, note = excluded.note, checked_on = excluded.checked_on, updated_at = now();
    end if;
    perform private.refresh_question(place, item);
  end loop;
  perform private.tidy_place(place);
  return public.shared_places(place) -> 0;
end
$$;

-- What this member has shared, for their profile and their data download.
create function public.my_activity() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'added', (select coalesce(jsonb_agg(c.place_id), '[]') from public.place_creators c where c.member_id = auth.uid()),
    'checks', (select coalesce(jsonb_object_agg(x.place_id, x.checks), '{}') from (
      select c.place_id, jsonb_build_object(
        'answers', coalesce(jsonb_object_agg(c.question, c.answer) filter (where c.answer is not null), '{}'),
        'dates', coalesce(jsonb_object_agg(c.question, c.checked_on) filter (where c.question <> 'notes'), '{}'),
        'capacity', max(c.capacity), 'notes', max(c.note)) as checks
      from public.contributions c where c.member_id = auth.uid() group by c.place_id) x))
$$;

-- Take back a place this member added. Once other people have added to it, it stays.
create function public.remove_my_place(place text) returns void
language plpgsql security definer set search_path = ''
as $$
declare me uuid := private.member();
begin
  perform pg_advisory_xact_lock(hashtextextended(place, 1));
  if not exists (select from public.place_creators c where c.place_id = place and c.member_id = me) then raise exception 'not_yours'; end if;
  if exists (select from public.contributions c where c.place_id = place and c.member_id is distinct from me) then raise exception 'others_added'; end if;
  delete from public.places p where p.id = place;
end
$$;

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'sign_in'; end if;
  delete from auth.users u where u.id = auth.uid();
end
$$;

-- For Queer Era only: block someone and undo everything they shared.
create function private.undo_member(member uuid) returns void
language plpgsql set search_path = ''
as $$
declare gone record;
begin
  update public.members m set blocked = true where m.id = member;
  delete from public.places p using public.place_creators c where c.place_id = p.id and c.member_id = member
    and not exists (select from public.contributions o where o.place_id = p.id and o.member_id is distinct from member);
  for gone in delete from public.contributions c where c.member_id = member returning c.place_id, c.question loop
    perform private.refresh_question(gone.place_id, gone.question);
    perform private.tidy_place(gone.place_id);
  end loop;
end
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.shared_places(text), public.join_place_compass(date), public.share_place(text, jsonb, jsonb),
  public.my_activity(), public.remove_my_place(text), public.delete_my_account() from public, anon, authenticated;
grant execute on function public.shared_places(text) to anon, authenticated, service_role;
grant execute on function public.join_place_compass(date), public.share_place(text, jsonb, jsonb),
  public.my_activity(), public.remove_my_place(text), public.delete_my_account() to authenticated;
