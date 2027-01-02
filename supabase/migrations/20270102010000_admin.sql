-- The admin area: who may use it, what they can change, and how to undo it.
-- Every action is a function here that checks the staff table each time, so a
-- removed admin loses access at once. The page at /admin is only a screen.

/* ---------- Who works here ---------- */

create table public.staff (
  member_id uuid primary key references public.members (id) on delete cascade,
  role text not null check (role in ('admin', 'leader')),
  -- A leader looks after everything within this many kilometers of a point.
  area text,
  lon float8,
  lat float8,
  km float8 check (km > 0 and km <= 100),
  since timestamptz not null default now(),
  ends_on date,
  check (role = 'admin' or num_nonnulls(area, lon, lat, km, ends_on) = 5)
);

-- Everything staff do. Rows are only ever added. "before" is what Undo puts back.
create table public.admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid references public.members (id) on delete set null,
  action text not null,
  place_id text,
  member_id uuid references public.members (id) on delete set null,
  reason text,
  before jsonb,
  undone_by bigint references public.admin_log (id)
);
create index admin_log_place on public.admin_log (place_id, id);
create index admin_log_member on public.admin_log (member_id, id);

/* ---------- New marks on what people share ---------- */

-- Trusted: this member has had one note or place approved, so the next ones show right away.
alter table public.members add column trusted boolean not null default false;
update public.members m set trusted = true where exists (select from public.contributions c where c.member_id = m.id);

alter table public.contributions
  add column created_at timestamptz not null default now(),
  -- Waiting for review.
  add column held boolean not null default false,
  -- The log entry that hid it. Null means it counts.
  add column hidden_by bigint references public.admin_log (id),
  add column imported boolean not null default false,
  -- Ties together what one deleted account shared, for 90 days, without saying whose it was.
  add column trail uuid;
update public.contributions set created_at = updated_at;

alter table public.places
  add column held boolean not null default false,
  add column hidden_by bigint references public.admin_log (id),
  add column gone_on date,
  -- False while nobody else should see it, or when nothing is left to show. Kept by private.tidy_place.
  add column shown boolean not null default true;

alter table public.place_answers
  add column verified_on date,
  add column imported boolean not null default false;

alter table public.reports
  add column handled_by uuid references public.members (id) on delete set null,
  add column note text,
  -- A leader's suggested correction, for an admin to apply.
  add column proposal jsonb;

-- What staff confirmed or settled. It counts like an answer, and wins over what was said before it.
create table public.verifications (
  place_id text not null references public.places (id) on delete cascade,
  question text not null references public.rubric_questions (key),
  answer text check (answer in ('yes', 'no', 'sometimes')),
  capacity integer check (capacity > 0),
  checked_on date not null,
  made_at timestamptz not null default now(),
  made_by uuid references public.members (id) on delete set null,
  primary key (place_id, question),
  check (num_nonnulls(answer, capacity) = 1)
);

-- Earlier versions of answers. Kept for a year.
create table public.answer_history (
  id bigint generated always as identity primary key,
  member_id uuid references public.members (id) on delete set null,
  trail uuid,
  place_id text not null,
  question text not null,
  answer text,
  capacity integer,
  note text,
  checked_on date not null,
  replaced_at timestamptz not null default now()
);
create index answer_history_place on public.answer_history (place_id, replaced_at);
create index answer_history_member on public.answer_history (member_id);

-- Corrections by staff. Kept apart from both lists, and put back by a trigger when a
-- list is loaded again, so a refresh can't undo them. "original" is what the list said.
create table public.place_fixes (
  place_id text primary key,
  name text, type text, icon text, address text, town text,
  lon float8, lat float8,
  gone_on date,
  merged_into text,
  hidden_by bigint references public.admin_log (id),
  original jsonb not null,
  updated_at timestamptz not null default now()
);

create table private.trails (id uuid primary key, left_at timestamptz not null default now());
-- Blocked email addresses, scrambled with a key that never leaves the database.
create table private.blocked_emails (code bytea primary key, blocked_at timestamptz not null default now());
create table private.keys (name text primary key, value bytea not null);
insert into private.keys values ('emails', uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
-- When each kind of alert last went out.
create table private.alerts (kind text primary key, sent_at timestamptz not null);

alter table public.staff enable row level security;
alter table public.admin_log enable row level security;
alter table public.verifications enable row level security;
alter table public.answer_history enable row level security;
alter table public.place_fixes enable row level security;
revoke all on public.staff, public.admin_log, public.verifications, public.answer_history, public.place_fixes from anon, authenticated;

-- Hidden means hidden everywhere, also when someone reads the tables directly.
drop policy "Anyone can read" on public.places;
create policy "Anyone can read what is shown" on public.places for select to anon, authenticated using (shown);
drop policy "Anyone can read" on public.place_answers;
create policy "Anyone can read what is shown" on public.place_answers for select to anon, authenticated
  using (exists (select from public.places p where p.id = place_id));

/* ---------- Checks ---------- */

create function private.spot_of(place text) returns extensions.geometry
language sql stable set search_path = ''
as $$ select coalesce((select p.location from public.places p where p.id = place), (select m.location from public.map_places m where m.id = place)) $$;

-- The staff member asking, or an error. Admins need their authenticator app every time
-- they sign in. Leaders are let in only where leaders_too is set, and only in their area.
create function private.staff(leaders_too boolean default false, place text default null) returns public.staff
language plpgsql stable set search_path = ''
as $$
declare me public.staff; spot extensions.geometry;
begin
  select s.* into me from public.staff s where s.member_id = private.member() and (s.ends_on is null or s.ends_on >= current_date);
  if me.member_id is null then raise exception 'staff_only'; end if;
  if me.role = 'admin' then
    if (select auth.jwt()) ->> 'aal' is distinct from 'aal2' then raise exception 'second_step'; end if;
  elsif not leaders_too then raise exception 'staff_only';
  elsif place is not null then
    spot := private.spot_of(place);
    if spot is null or extensions.st_distancesphere(spot, extensions.st_setsrid(extensions.st_makepoint(me.lon, me.lat), 4326)) > me.km * 1000 then raise exception 'outside_area'; end if;
  end if;
  return me;
end
$$;

create function private.in_area(me public.staff, place text) returns boolean
language sql stable set search_path = ''
as $$ select me.role = 'admin' or coalesce(extensions.st_distancesphere(private.spot_of(place), extensions.st_setsrid(extensions.st_makepoint(me.lon, me.lat), 4326)) <= me.km * 1000, false) $$;

create function private.log(action text, place text, member uuid, reason text, before jsonb default null) returns bigint
language plpgsql set search_path = ''
as $$
declare made bigint;
begin
  if length(reason) > 500 then raise exception 'too_long'; end if;
  insert into public.admin_log (actor, action, place_id, member_id, reason, before)
  values (auth.uid(), log.action, place, member, nullif(trim(log.reason), ''), log.before) returning id into made;
  return made;
end
$$;

-- "sam+maps@Example.com" and "sam@example.com" are the same inbox.
create function private.email_code(email text) returns bytea
language sql stable set search_path = ''
as $$ select sha256(k.value || convert_to(regexp_replace(lower(trim(email)), '\+[^@]*@', '@'), 'UTF8')) from private.keys k where k.name = 'emails' $$;

/* ---------- Showing the right answer ---------- */

-- The newest answer wins. "Unsure" never replaces something a person knew, and an
-- imported answer never replaces a person's. An answer is verified when staff
-- confirmed it, or when two people gave the same one.
create or replace function private.refresh_question(place text, wanted text) returns void
language plpgsql set search_path = ''
as $$
declare best record; sure date;
begin
  if wanted = 'notes' then
    update public.places p set notes = (select c.note from public.contributions c
      where c.place_id = place and c.question = 'notes' and not c.held and c.hidden_by is null
      order by c.checked_on desc, c.updated_at desc, c.id desc limit 1) where p.id = place;
    return;
  end if;
  select * into best from (
    select c.answer, c.capacity, c.checked_on, c.updated_at as at, c.imported, c.id from public.contributions c
      where c.place_id = place and c.question = wanted and not c.held and c.hidden_by is null
    union all
    select v.answer, v.capacity, v.checked_on, v.made_at, false, null from public.verifications v where v.place_id = place and v.question = wanted
  ) x order by x.answer is not distinct from 'unsure', x.imported, x.checked_on desc, x.at desc, x.id desc limit 1;
  if best.checked_on is null then
    delete from public.place_answers a where a.place_id = place and a.question = wanted;
    return;
  end if;
  if best.answer is distinct from 'unsure' then
    select max(x.day) into sure from (
      select v.checked_on as day from public.verifications v
        where v.place_id = place and v.question = wanted and v.answer is not distinct from best.answer and v.capacity is not distinct from best.capacity
      union all
      select max(c.checked_on) from public.contributions c
        where c.place_id = place and c.question = wanted and not c.held and c.hidden_by is null and not c.imported
          and c.answer is not distinct from best.answer and c.capacity is not distinct from best.capacity
        having count(distinct c.member_id) >= 2) x;
  end if;
  insert into public.place_answers (place_id, question, answer, capacity, checked_on, verified_on, imported)
  values (place, wanted, best.answer, best.capacity, best.checked_on, sure, best.imported)
  on conflict (place_id, question) do update set answer = excluded.answer, capacity = excluded.capacity,
    checked_on = excluded.checked_on, verified_on = excluded.verified_on, imported = excluded.imported;
end
$$;

-- A public-map place with nothing left about it goes back to being unknown. One with
-- only hidden or waiting things keeps them, but looks unknown to everyone.
create or replace function private.tidy_place(place text) returns void
language plpgsql set search_path = ''
as $$
begin
  delete from public.places p where p.id = place and p.map_place_id is not null and p.notes is null and p.hidden_by is null
    and not exists (select from public.place_answers a where a.place_id = p.id)
    and not exists (select from public.contributions c where c.place_id = p.id);
  update public.places p set shown = not p.held and p.hidden_by is null
    and (p.map_place_id is null or p.notes is not null or exists (select from public.place_answers a where a.place_id = p.id))
    where p.id = place;
end
$$;

create function private.refresh_place(place text) returns void
language plpgsql set search_path = ''
as $$
declare item text;
begin
  for item in select c.question from public.contributions c where c.place_id = place
    union select a.question from public.place_answers a where a.place_id = place
    union select v.question from public.verifications v where v.place_id = place union select 'notes' loop
    perform private.refresh_question(place, item);
  end loop;
  perform private.tidy_place(place);
end
$$;

create function private.keep_history() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.member_id is null or (tg_op = 'UPDATE' and (old.answer, old.capacity, old.note, old.checked_on) is not distinct from (new.answer, new.capacity, new.note, new.checked_on)) then return null; end if;
  insert into public.answer_history (member_id, place_id, question, answer, capacity, note, checked_on)
  -- The account may be on its way out, and then nothing may point at it.
  values ((select m.id from public.members m where m.id = old.member_id), old.place_id, old.question, old.answer, old.capacity, old.note, old.checked_on);
  return null;
end
$$;
create trigger keep_history after update or delete on public.contributions for each row execute function private.keep_history();

/* ---------- Corrections that stay ---------- */

-- Runs whenever a place is written. New facts from a list go to "original", and the
-- corrections are laid over them again.
create function private.keep_fixes() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  fix public.place_fixes;
  now_is jsonb;
  was jsonb := '{}';
  fresh jsonb;
  item text;
begin
  if to_jsonb(new) ->> 'map_place_id' is not null then return new; end if;
  select * into fix from public.place_fixes f where f.place_id = new.id;
  if fix.place_id is null then return new; end if;
  now_is := private.facts(to_jsonb(new), new.location);
  if tg_op = 'UPDATE' then was := private.facts(to_jsonb(old), old.location); end if;
  fresh := fix.original;
  for item in select jsonb_object_keys(now_is) loop
    if tg_op = 'INSERT' or now_is -> item is distinct from was -> item then fresh := fresh || jsonb_build_object(item, now_is -> item); end if;
  end loop;
  if fresh is distinct from fix.original then update public.place_fixes f set original = fresh where f.place_id = new.id; end if;
  new.name := coalesce(fix.name, fresh ->> 'name');
  new.type := coalesce(fix.type, fresh ->> 'type');
  new.icon := coalesce(fix.icon, fresh ->> 'icon');
  new.address := coalesce(fix.address, fresh ->> 'address');
  new.town := coalesce(fix.town, fresh ->> 'town');
  new.gone_on := coalesce(fix.gone_on, (fresh ->> 'gone_on')::date);
  new.location := extensions.st_setsrid(extensions.st_makepoint(coalesce(fix.lon, (fresh ->> 'lon')::float8), coalesce(fix.lat, (fresh ->> 'lat')::float8)), 4326);
  if tg_table_name = 'map_places' then
    new.source := fresh ->> 'source';
    if fix.hidden_by is not null then
      -- The list can be read directly, so a private home must really be gone from it.
      new.name := 'Hidden'; new.type := ''; new.address := ''; new.town := ''; new.source := 'hidden';
      new.gone_on := coalesce(new.gone_on, current_date);
      new.location := extensions.st_setsrid(extensions.st_makepoint(0, 0), 4326);
    end if;
  end if;
  return new;
end
$$;
create function private.facts(place jsonb, location extensions.geometry) returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('name', place -> 'name', 'type', place -> 'type', 'icon', place -> 'icon', 'address', place -> 'address', 'town', place -> 'town',
    'gone_on', place -> 'gone_on', 'source', place -> 'source', 'lon', extensions.st_x(location), 'lat', extensions.st_y(location))
$$;
create trigger keep_fixes before insert or update on public.map_places for each row execute function private.keep_fixes();
create trigger keep_fixes before insert or update on public.places for each row execute function private.keep_fixes();

-- Change a place's corrections, or take them all away with null.
create function private.put_fix(place text, fix jsonb) returns void
language plpgsql set search_path = ''
as $$
declare was jsonb; listed boolean := exists (select from public.map_places m where m.id = place);
begin
  select f.original into was from public.place_fixes f where f.place_id = place;
  if was is null then
    if fix is null then return; end if;
    if listed then select private.facts(to_jsonb(m), m.location) into was from public.map_places m where m.id = place;
    else select private.facts(to_jsonb(p), p.location) into was from public.places p where p.id = place; end if;
    if was is null then raise exception 'no_place'; end if;
  end if;
  delete from public.place_fixes f where f.place_id = place;
  if fix is not null then
    insert into public.place_fixes (place_id, name, type, icon, address, town, lon, lat, gone_on, merged_into, hidden_by, original)
    select place, r.name, r.type, r.icon, r.address, r.town, r.lon, r.lat, r.gone_on, r.merged_into, r.hidden_by, was
    from jsonb_populate_record(null::public.place_fixes, fix - 'original' - 'place_id' - 'updated_at') r;
  end if;
  -- Writing the list's own facts makes the trigger lay the corrections over them.
  if listed then
    update public.map_places m set name = was ->> 'name', type = was ->> 'type', icon = was ->> 'icon', address = was ->> 'address', town = was ->> 'town',
      gone_on = (was ->> 'gone_on')::date, source = was ->> 'source',
      location = extensions.st_setsrid(extensions.st_makepoint((was ->> 'lon')::float8, (was ->> 'lat')::float8), 4326) where m.id = place;
  else
    update public.places p set name = was ->> 'name', type = was ->> 'type', icon = was ->> 'icon', address = was ->> 'address', town = was ->> 'town',
      gone_on = (was ->> 'gone_on')::date,
      location = extensions.st_setsrid(extensions.st_makepoint((was ->> 'lon')::float8, (was ->> 'lat')::float8), 4326) where p.id = place;
  end if;
end
$$;

/* ---------- What everyone reads ---------- */

create or replace view public.community_places with (security_invoker = true) as
select p.id,
  coalesce(p.name, m.name) as name,
  coalesce(p.type, m.type) as type,
  coalesce(p.icon, m.icon) as icon,
  coalesce(p.address, m.address) as address,
  coalesce(p.town, m.town) as town,
  coalesce(p.state, m.state) as state,
  coalesce(p.location, m.location) as location,
  p.notes,
  coalesce(p.gone_on, m.gone_on) as gone_on
from public.places p left join public.map_places m on m.id = p.map_place_id;

create or replace function public.place_checks(place text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'answers', coalesce(jsonb_object_agg(question, answer) filter (where answer is not null), '{}'),
    'dates', coalesce(jsonb_object_agg(question, checked_on), '{}'),
    'capacity', max(capacity),
    'verified', coalesce(jsonb_object_agg(question, verified_on) filter (where verified_on is not null), '{}'),
    'imported', coalesce(jsonb_agg(question) filter (where imported), '[]'))
  from public.place_answers where place_id = place
$$;

-- All places, without closed ones. One place by its id always comes back, closed or not.
create or replace function public.shared_places(only_place text default null) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'type', c.type, 'icon', c.icon, 'address', c.address, 'town', c.town, 'state', c.state,
    'lon', extensions.st_x(c.location), 'lat', extensions.st_y(c.location), 'gone_on', c.gone_on, 'waiting', p.held,
    'notes', c.notes, 'details', p.details, 'checks', public.place_checks(c.id))), '[]')
  from public.community_places c join public.places p on p.id = c.id
  where case when only_place is null then p.shown and c.gone_on is null else c.id = only_place end
$$;

create or replace function public.get_place(place_id text)
returns table (id text, name text, type text, icon text, address text, town text, state text, lon float8, lat float8,
  notes text, gone_on date, checks jsonb)
language sql stable set search_path = ''
as $$
  select c.id, c.name, c.type, c.icon, c.address, c.town, c.state,
    extensions.st_x(c.location), extensions.st_y(c.location), c.notes, c.gone_on, public.place_checks(c.id)
  from public.community_places c where c.id = place_id
  union all
  select m.id, m.name, m.type, m.icon, m.address, m.town, m.state,
    extensions.st_x(m.location), extensions.st_y(m.location), null, m.gone_on, public.place_checks(m.id)
  from public.map_places m
  where m.id = place_id and m.source <> 'hidden' and not exists (select from public.places p where p.id = place_id)
$$;

create or replace function public.search_places(query text, page integer, near_lon float8, near_lat float8)
returns table (id text, name text, type text, icon text, address text, town text, state text, lon float8, lat float8,
  notes text, checks jsonb, total bigint)
language plpgsql stable set search_path = ''
as $$
declare
  wanted text := public.plain_text(trim(query));
  pattern text;
begin
  if wanted is null or length(wanted) < 2 or page < 0 then return; end if;
  pattern := replace(replace(replace(wanted, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  if length(wanted) > 2 then pattern := '%' || pattern; end if;
  -- Plan for this search text, so the text index is used.
  return query execute $q$
    with found as (
      -- search_text starts with the name.
      select p.id, left(p.search_text, length(p.name)) as plain_name, p.location from public.places p
        where p.map_place_id is null and p.gone_on is null and p.search_text like $1
      union all
      select m.id, left(m.search_text, length(m.name)), m.location from public.map_places m
        where m.gone_on is null and m.search_text like $1
          and m.id not in (select p.replaces_map_id from public.places p where p.replaces_map_id is not null)
    ), one_page as (
      select f.id, f.plain_name like $1 as by_name, f.plain_name,
        -- Null without a point, which leaves the order to the name.
        extensions.st_distancesphere(f.location, extensions.st_setsrid(extensions.st_makepoint($3, $4), 4326)) as distance,
        (select count(*) from found) as total
      from found f
      order by by_name desc, distance, f.plain_name collate "C", f.id collate "C" limit 40 offset $2::bigint * 40
    )
    select g.id, g.name, g.type, g.icon, g.address, g.town, g.state, g.lon, g.lat, g.notes, g.checks, o.total
    from one_page o cross join lateral public.get_place(o.id) g
    order by o.by_name desc, o.distance, o.plain_name collate "C", o.id collate "C"
  $q$ using pattern, page, near_lon, near_lat;
end
$$;

-- Where a repeated place went.
create function public.merged_into(place text) returns text
language sql stable security definer set search_path = ''
as $$ select f.merged_into from public.place_fixes f where f.place_id = place and f.hidden_by is null $$;

/* ---------- Members ---------- */

-- An address that was blocked stays blocked, also after its account was deleted.
create or replace function public.join_place_compass(terms date) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'sign_in'; end if;
  insert into public.members (id, terms, blocked)
  select u.id, join_place_compass.terms, exists (select from private.blocked_emails b where b.code = private.email_code(u.email)) from auth.users u where u.id = auth.uid()
  on conflict (id) do update set terms = greatest(public.members.terms, excluded.terms);
end
$$;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare trace uuid := gen_random_uuid();
begin
  if auth.uid() is null then raise exception 'sign_in'; end if;
  perform private.forget_old();
  if exists (select from public.staff s where s.member_id = auth.uid() and s.role = 'admin')
    and not exists (select from public.staff s where s.member_id <> auth.uid() and s.role = 'admin') then raise exception 'last_admin'; end if;
  if exists (select from public.contributions c where c.member_id = auth.uid()) then
    insert into private.trails (id) values (trace);
    update public.contributions c set trail = trace where c.member_id = auth.uid();
    update public.answer_history h set trail = trace where h.member_id = auth.uid();
  end if;
  delete from auth.users u where u.id = auth.uid();
end
$$;

-- Old links and old versions go away by themselves, whenever someone opens the admin area or deletes an account.
create function private.forget_old() returns void
language plpgsql set search_path = ''
as $$
begin
  update public.contributions c set trail = null from private.trails t where c.trail = t.id and t.left_at < now() - interval '90 days';
  update public.answer_history h set trail = null from private.trails t where h.trail = t.id and t.left_at < now() - interval '90 days';
  delete from private.trails t where t.left_at < now() - interval '90 days';
  delete from public.answer_history h where h.replaced_at < now() - interval '1 year';
end
$$;

create or replace function public.share_place(place text, answers jsonb, about jsonb default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := private.member();
  known boolean := (select m.trusted from public.members m where m.id = private.member());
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
  if exists (select from public.places p where p.id = place and p.hidden_by is not null)
    or exists (select from public.place_fixes f where f.place_id = place and (f.hidden_by is not null or f.merged_into is not null)) then raise exception 'no_place'; end if;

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
      insert into public.places (id, name, type, icon, address, town, state, location, held, details)
      values (place, private.short(about, 'name', 120), array_to_string(kinds, ', '), about ->> 'icon', private.short(about, 'address', 200), '', near.state, spot, not known,
        jsonb_strip_nulls(jsonb_build_object(
          'description', private.short(about, 'description', 2000), 'categories', to_jsonb(kinds),
          'website', private.short(about, 'website', 500), 'phone', private.short(about, 'phone', 40),
          'social', about -> 'social', 'hours', about -> 'hours', 'alwaysOpen', about -> 'alwaysOpen')))
      on conflict (id) do update set name = excluded.name, type = excluded.type, icon = excluded.icon, address = excluded.address,
        state = excluded.state, location = excluded.location, details = excluded.details;
      insert into public.place_creators (place_id, member_id) values (place, me) on conflict do nothing;
    elsif not exists (select from public.places p where p.id = place) then raise exception 'no_place';
    end if;
    -- While a place waits for review, only the person who added it can add to it.
    if exists (select from public.places p where p.id = place and p.held)
      and not exists (select from public.place_creators c where c.place_id = place and c.member_id = me) then raise exception 'no_place'; end if;
  else
    -- Only the id, so nothing from the public-map list is copied.
    insert into public.places (id, map_place_id, shown) select m.id, m.id, false from public.map_places m where m.id = place on conflict do nothing;
    if not exists (select from public.places p where p.id = place) then raise exception 'no_place'; end if;
  end if;
  perform private.before_answers(me, place, answers);

  for item, given in select * from jsonb_each(answers) loop
    if item <> 'notes' and not exists (select from public.rubric_questions q where q.key = item) then raise exception 'not_valid'; end if;
    if given = 'null' then
      delete from public.contributions c where c.member_id = me and c.place_id = place and c.question = item;
    else
      checked := (given ->> 'on')::date;
      -- A day of room, because the database's day can differ from the person's.
      if checked is null or checked > current_date + 1 or checked < date '2000-01-01' then raise exception 'not_valid'; end if;
      insert into public.contributions as c (member_id, place_id, question, answer, capacity, note, checked_on, held)
      values (me, place, item, given ->> 'answer', (given ->> 'capacity')::integer, private.short(given, 'note', 2000), checked, item = 'notes' and not known)
      on conflict (member_id, place_id, question) do update
        set answer = excluded.answer, capacity = excluded.capacity, note = excluded.note, checked_on = excluded.checked_on, updated_at = now(),
          -- Sending a hidden thing again doesn't bring it back. A new note after a hidden one waits for review.
          held = case when c.note is not distinct from excluded.note then c.held else excluded.held or (c.hidden_by is not null and c.question = 'notes') end,
          hidden_by = case when (c.answer, c.capacity, c.note) is not distinct from (excluded.answer, excluded.capacity, excluded.note) then c.hidden_by end;
    end if;
    perform private.refresh_question(place, item);
  end loop;
  perform private.tidy_place(place);
  if exists (select from public.contributions c where c.place_id = place and c.member_id = me and c.held)
    or exists (select from public.places p where p.id = place and p.held) then perform private.alert('review'); end if;
  return public.shared_places(place) -> 0;
end
$$;
-- Filled in by the next file, which counts points.
create function private.before_answers(me uuid, place text, answers jsonb) returns void language sql set search_path = '' as $$ select $$;

-- Also says what is still waiting, so the person who sent it can see that.
create or replace function public.my_activity() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'added', (select coalesce(jsonb_agg(c.place_id), '[]') from public.place_creators c join public.places p on p.id = c.place_id where c.member_id = auth.uid() and p.hidden_by is null),
    'waiting', (select coalesce(jsonb_agg(public.shared_places(c.place_id) -> 0), '[]') from public.place_creators c join public.places p on p.id = c.place_id where c.member_id = auth.uid() and p.held and p.hidden_by is null),
    'waiting_notes', (select coalesce(jsonb_agg(c.place_id), '[]') from public.contributions c where c.member_id = auth.uid() and c.held and c.hidden_by is null),
    'role', (select s.role from public.staff s join public.members m on m.id = s.member_id where s.member_id = auth.uid() and not m.blocked and (s.ends_on is null or s.ends_on >= current_date)),
    'checks', (select coalesce(jsonb_object_agg(x.place_id, x.checks), '{}') from (
      select c.place_id, jsonb_build_object(
        'answers', coalesce(jsonb_object_agg(c.question, c.answer) filter (where c.answer is not null), '{}'),
        'dates', coalesce(jsonb_object_agg(c.question, c.checked_on) filter (where c.question <> 'notes'), '{}'),
        'capacity', max(c.capacity), 'notes', max(c.note)) as checks
      from public.contributions c where c.member_id = auth.uid() and c.hidden_by is null group by c.place_id) x))
$$;

/* ---------- Email alerts ---------- */

-- Sends through Resend when the keys are in Supabase's Vault (see supabase/README.md),
-- and does nothing without them. It never says what was reported or where.
create function private.alert(kind text) returns void
language plpgsql set search_path = ''
as $$
declare
  secret text; receiver text;
  pause interval := case kind when 'urgent' then interval '0' when 'report' then interval '10 minutes' else interval '12 hours' end;
  about text := case kind when 'urgent' then 'An urgent report needs you' when 'report' then 'A new report is waiting' else 'Something is waiting for review' end;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then return; end if;
  execute 'select max(decrypted_secret) filter (where name = ''resend_key''), max(decrypted_secret) filter (where name = ''alert_to'') from vault.decrypted_secrets' into secret, receiver;
  if secret is null then return; end if;
  insert into private.alerts as a (kind, sent_at) values (alert.kind, now())
  on conflict (kind) do update set sent_at = now() where a.sent_at <= now() - pause;
  if not found then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3)' using 'https://api.resend.com/emails',
    jsonb_build_object('Authorization', 'Bearer ' || secret, 'Content-Type', 'application/json'),
    jsonb_build_object('from', 'Place Compass <alerts@mail.placecompass.org>', 'to', jsonb_build_array(coalesce(receiver, 'support@queerera.org')), 'subject', about,
      'text', about || '. Open the admin area to see it: https://www.placecompass.org/admin' || chr(10) || chr(10) || 'This email leaves out the details because they may be private.');
exception when others then
  raise warning 'alert failed: %', sqlerrm; -- A failed email never loses a report.
end
$$;
do $$ begin
  if exists (select from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net; end if;
end $$;

create function private.report_alert() returns trigger language plpgsql security definer set search_path = ''
as $$ begin perform private.alert(case when new.reason in ('harmful', 'private') then 'urgent' else 'report' end); return null; end $$;
create trigger report_alert after insert on public.reports for each row execute function private.report_alert();

/* ---------- Reading, for staff ---------- */

-- Who is asking and whether they still need their authenticator app. Null for everyone else.
create function public.admin_me() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('role', s.role, 'area', s.area, 'ends_on', s.ends_on, 'second_step', s.role = 'admin' and (select auth.jwt()) ->> 'aal' is distinct from 'aal2')
  from public.staff s join public.members m on m.id = s.member_id
  where s.member_id = auth.uid() and not m.blocked and (s.ends_on is null or s.ends_on >= current_date)
$$;

create function private.place_line(place text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', place, 'name', coalesce(f.original ->> 'name', p.name, m.name, 'A removed place'),
    'address', concat_ws(', ', nullif(coalesce(f.original ->> 'address', p.address, m.address), ''), nullif(coalesce(f.original ->> 'town', p.town, m.town), ''), coalesce(p.state, m.state)))
    || case when f.hidden_by is null and f.name is not null then jsonb_build_object('name', f.name) else '{}' end
  from (select 1) one left join public.places p on p.id = place left join public.map_places m on m.id = place left join public.place_fixes f on f.place_id = place
$$;

-- A short name for a member, because staff work with codes and not with email addresses.
create function private.who(member uuid) returns text
language sql immutable set search_path = ''
as $$ select 'Member ' || upper(left(member::text, 6)) $$;

-- Admins see who; leaders don't.
create function private.person(me public.staff, member uuid, trail uuid default null) returns jsonb
language sql stable set search_path = ''
as $$
  select case when me.role <> 'admin' then null
    when member is not null then jsonb_build_object('id', member, 'name', private.who(member))
    when trail is not null then jsonb_build_object('trail', trail, 'name', 'Deleted account ' || upper(left(trail::text, 6))) end
$$;

create function public.admin_reports(done boolean default false, page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true);
begin
  return (select coalesce(jsonb_agg(x.line order by x.n), '[]') from (
    select row_number() over () as n, y.line from (
      select jsonb_build_object('id', r.id, 'place', private.place_line(r.place_id), 'reason', r.reason, 'details', r.details, 'at', r.created_at,
        'proposal', r.proposal, 'handled_at', r.handled_at, 'outcome', r.outcome, 'note', r.note,
        'by', private.person(me, r.member_id), 'handled_by', private.person(me, r.handled_by)) as line
      from public.reports r
      where (r.handled_at is not null) = done
        and (me.role = 'admin' or (r.reason not in ('harmful', 'private') and r.proposal is null and private.in_area(me, r.place_id)))
      order by case when done then null else r.reason not in ('harmful', 'private') end, case when done then r.handled_at end desc, r.created_at
      limit 50 offset greatest(page, 0) * 50) y) x);
end
$$;

-- Everything about one place.
create function public.admin_place(place text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true, place); facts jsonb;
begin
  select jsonb_build_object('id', place, 'name', coalesce(p.name, m.name), 'type', coalesce(p.type, m.type), 'icon', coalesce(p.icon, m.icon),
    'address', coalesce(p.address, m.address), 'town', coalesce(p.town, m.town), 'state', coalesce(p.state, m.state),
    'lon', extensions.st_x(coalesce(p.location, m.location)), 'lat', extensions.st_y(coalesce(p.location, m.location)),
    'description', p.details ->> 'description', 'website', p.details ->> 'website', 'held', coalesce(p.held, false), 'hidden', p.hidden_by is not null or f.hidden_by is not null,
    'gone_on', coalesce(p.gone_on, m.gone_on), 'merged_into', f.merged_into, 'original', case when f.place_id is not null then f.original end, 'notes', p.notes,
    'added_by', private.person(me, c.member_id), 'checks', public.place_checks(place))
  into facts from (select 1) one left join public.places p on p.id = place left join public.map_places m on m.id = place
    left join public.place_fixes f on f.place_id = place left join public.place_creators c on c.place_id = place
  where p.id is not null or m.id is not null;
  if facts is null then raise exception 'no_place'; end if;
  return facts || jsonb_build_object(
    'given', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'question', c.question, 'answer', c.answer, 'capacity', c.capacity, 'note', c.note, 'on', c.checked_on,
      'at', c.updated_at, 'held', c.held, 'hidden', c.hidden_by is not null, 'imported', c.imported, 'by', private.person(me, c.member_id, c.trail)) order by c.updated_at desc), '[]')
      from public.contributions c where c.place_id = place),
    'history', case when me.role = 'admin' then (select coalesce(jsonb_agg(h.line), '[]') from (select jsonb_build_object('question', h.question, 'answer', h.answer, 'capacity', h.capacity, 'note', h.note,
      'on', h.checked_on, 'at', h.replaced_at, 'by', private.person(me, h.member_id, h.trail)) as line from public.answer_history h where h.place_id = place order by h.replaced_at desc limit 50) h) end,
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details, 'at', r.created_at, 'proposal', r.proposal) order by r.created_at), '[]')
      from public.reports r where r.place_id = place and r.handled_at is null and (me.role = 'admin' or r.reason not in ('harmful', 'private'))),
    'log', case when me.role = 'admin' then private.log_lines(place => place) end);
end
$$;

create function private.log_lines(place text default null, member uuid default null, page integer default 0) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(x.line order by x.id desc), '[]') from (
    select l.id, jsonb_build_object('id', l.id, 'at', l.at, 'action', l.action, 'reason', l.reason, 'undone', l.undone_by is not null, 'can_undo', l.before is not null and l.undone_by is null,
      'actor', coalesce(private.who(l.actor), 'A deleted account'), 'place', case when l.place_id is not null then private.place_line(l.place_id) end,
      'member', case when l.member_id is not null then jsonb_build_object('id', l.member_id, 'name', private.who(l.member_id)) end) as line
    from public.admin_log l
    where (log_lines.place is null or l.place_id = log_lines.place) and (log_lines.member is null or l.member_id = log_lines.member)
    order by l.id desc limit 50 offset greatest(page, 0) * 50) x
$$;

create function public.admin_activity(page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable begin perform private.staff(); return private.log_lines(page => page); end $$;

-- Places staff changed, and places waiting for review. Hidden places can't be found by searching.
create function public.admin_places(kind text, page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
begin
  perform private.staff();
  return (select coalesce(jsonb_agg(private.place_line(x.id) || jsonb_build_object('at', x.at) order by x.at desc), '[]') from (
    select f.place_id as id, f.updated_at as at from public.place_fixes f
      where case kind when 'hidden' then f.hidden_by is not null when 'closed' then f.hidden_by is null and f.gone_on is not null
        when 'corrected' then f.hidden_by is null and f.gone_on is null else false end
    union select p.id, p.created_at from public.places p where case kind when 'hidden' then p.hidden_by is not null when 'waiting' then p.held and p.hidden_by is null else false end
    order by at desc limit 50 offset greatest(page, 0) * 50) x);
end
$$;

create function public.admin_members(kind text default 'all', page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
begin
  perform private.staff();
  return (select coalesce(jsonb_agg(private.member_line(x.id) order by x.joined_at desc), '[]') from (
    select m.id, m.joined_at from public.members m
    where case kind when 'blocked' then m.blocked when 'staff' then exists (select from public.staff s where s.member_id = m.id) else true end
    order by m.joined_at desc limit 50 offset greatest(page, 0) * 50) x);
end
$$;

create function private.member_line(member uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', m.id, 'name', private.who(m.id), 'joined_at', m.joined_at, 'blocked', m.blocked, 'trusted', m.trusted, 'role', s.role, 'area', s.area,
    'answers', (select count(*) from public.contributions c where c.member_id = m.id and c.hidden_by is null),
    'hidden', (select count(*) from public.contributions c where c.member_id = m.id and c.hidden_by is not null),
    'places', (select count(*) from public.place_creators c where c.member_id = m.id),
    'reports', (select count(*) from public.reports r where r.member_id = m.id))
  from public.members m left join public.staff s on s.member_id = m.id where m.id = member
$$;

create function private.shared_lines(member uuid, trail uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(x.line order by x.at desc), '[]') from (
    select max(c.updated_at) as at, jsonb_build_object('place', private.place_line(c.place_id), 'at', max(c.updated_at), 'answers', count(*), 'hidden', count(*) filter (where c.hidden_by is not null)) as line
    from public.contributions c where c.member_id = shared_lines.member or c.trail = shared_lines.trail group by c.place_id order by 1 desc limit 100) x
$$;

create function public.admin_member(member uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
begin
  perform private.staff();
  if not exists (select from public.members m where m.id = member) then raise exception 'no_member'; end if;
  return private.member_line(member) || jsonb_build_object('shared', private.shared_lines(member, null), 'log', private.log_lines(member => member));
end
$$;

-- What a deleted account shared, for 90 days.
create function public.admin_trail(trail uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable begin perform private.staff(); return jsonb_build_object('name', 'Deleted account ' || upper(left(trail::text, 6)), 'shared', private.shared_lines(null, trail)); end $$;

-- Someone writes in and gives their address. Looking is logged, with no address in the log.
create function public.admin_find_email(email text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare found uuid;
begin
  perform private.staff();
  select m.id into found from auth.users u join public.members m on m.id = u.id where lower(u.email) = lower(trim(admin_find_email.email));
  if found is not null then perform private.log('found_by_email', null, found, null); end if;
  return case when found is not null then private.member_line(found) end;
end
$$;

create function public.admin_see_email(member uuid, reason text) returns text
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
begin
  perform private.staff();
  if coalesce(trim(reason), '') = '' then raise exception 'reason'; end if;
  perform private.log('saw_email', null, member, reason);
  return (select u.email from auth.users u join public.members m on m.id = u.id where u.id = member);
end
$$;

/* ---------- Actions ---------- */

-- A report that led to something, or that didn't.
create function public.admin_close_report(report bigint, outcome text, note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true); r public.reports;
begin
  select * into r from public.reports x where x.id = report for update;
  if r.id is null or r.handled_at is not null then raise exception 'already_done'; end if;
  if not private.in_area(me, r.place_id) or (me.role <> 'admin' and (r.reason in ('harmful', 'private') or r.proposal is not null)) then raise exception 'outside_area'; end if;
  if outcome not in ('fixed', 'no_problem', 'cannot_tell', 'spam') then raise exception 'not_valid'; end if;
  if length(note) > 500 then raise exception 'too_long'; end if;
  update public.reports x set handled_at = now(), handled_by = me.member_id, outcome = admin_close_report.outcome, note = nullif(trim(admin_close_report.note), '') where x.id = report;
  perform private.log('closed_report', r.place_id, null, coalesce(nullif(trim(note), ''), outcome), jsonb_build_object('report', report));
end
$$;

create function private.fix_now(place text) returns jsonb
language sql stable set search_path = ''
as $$ select to_jsonb(f) from public.place_fixes f where f.place_id = place $$;

create function private.need_place(place text) returns void
language plpgsql set search_path = ''
as $$ begin
  perform pg_advisory_xact_lock(hashtextextended(place, 1));
  if not exists (select from public.places p where p.id = place) and not exists (select from public.map_places m where m.id = place) then raise exception 'no_place'; end if;
end $$;

-- Change the name, address, kind or location. A leader's correction becomes a report for an admin.
create function public.admin_correct_place(place text, change jsonb, reason text default null) returns text
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true, place); was jsonb; clean jsonb;
begin
  perform private.need_place(place);
  clean := jsonb_strip_nulls(jsonb_build_object('name', private.short(change, 'name', 120), 'type', private.short(change, 'type', 200), 'icon', change ->> 'icon',
    'address', private.short(change, 'address', 200), 'town', private.short(change, 'town', 80), 'lon', (change ->> 'lon')::float8, 'lat', (change ->> 'lat')::float8));
  if clean = '{}' or (clean ? 'lon') <> (clean ? 'lat') then raise exception 'not_valid'; end if;
  if clean ? 'icon' and clean ->> 'icon' not in ('cafe', 'food', 'shop', 'arts', 'library', 'park', 'clinic', 'community', 'transit') then raise exception 'not_valid'; end if;
  if clean ? 'lon' and not ((clean ->> 'lon')::float8 between -73.8 and -66.85 and (clean ->> 'lat')::float8 between 40.9 and 47.55) then raise exception 'outside'; end if;
  if me.role <> 'admin' then
    insert into public.reports (member_id, place_id, reason, details, proposal) values (me.member_id, place, 'wrong_details', private.short(jsonb_build_object('d', reason), 'd', 500), clean);
    return 'suggested';
  end if;
  was := private.fix_now(place);
  perform private.log('corrected_place', place, null, reason, jsonb_build_object('fix', was));
  perform private.put_fix(place, coalesce(was, '{}') || clean);
  return 'done';
end
$$;

create function public.admin_close_place(place text, closed_on date, reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare was jsonb;
begin
  perform private.staff();
  perform private.need_place(place);
  if closed_on is null or closed_on > current_date + 1 then raise exception 'not_valid'; end if;
  was := private.fix_now(place);
  perform private.log('closed_place', place, null, reason, jsonb_build_object('fix', was));
  perform private.put_fix(place, coalesce(was, '{}') || jsonb_build_object('gone_on', closed_on));
end
$$;

create function public.admin_hide_place(place text, reason text) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare was jsonb; entry bigint;
begin
  perform private.staff();
  perform private.need_place(place);
  if coalesce(trim(reason), '') = '' then raise exception 'reason'; end if;
  was := private.fix_now(place);
  if was ->> 'hidden_by' is not null or exists (select from public.places p where p.id = place and p.hidden_by is not null) then raise exception 'already_done'; end if;
  entry := private.log('hid_place', place, null, reason, jsonb_build_object('fix', was));
  perform private.put_fix(place, coalesce(was, '{}') || jsonb_build_object('hidden_by', entry));
  update public.places p set hidden_by = entry where p.id = place;
  perform private.tidy_place(place);
end
$$;

-- The same place twice: move what people said to the one that stays.
create function public.admin_merge_place(place text, into_place text, reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare was jsonb; moved jsonb;
begin
  perform private.staff();
  if place = into_place then raise exception 'not_valid'; end if;
  perform private.need_place(least(place, into_place));
  perform private.need_place(greatest(place, into_place));
  if exists (select from public.place_fixes f where f.place_id in (place, into_place) and (f.merged_into is not null or f.hidden_by is not null))
    or exists (select from public.place_fixes f where f.merged_into = place) then raise exception 'not_valid'; end if;
  insert into public.places (id, map_place_id, shown) select m.id, m.id, false from public.map_places m where m.id = into_place on conflict do nothing;
  -- Someone who answered the same question at both keeps their answer at the one that stays.
  with gone as (
    update public.contributions c set place_id = into_place where c.place_id = place
      and not exists (select from public.contributions o where o.place_id = into_place and o.question = c.question and o.member_id = c.member_id) returning c.id)
  select coalesce(jsonb_agg(gone.id), '[]') into moved from gone;
  was := private.fix_now(place);
  perform private.log('merged_place', place, null, reason, jsonb_build_object('fix', was, 'moved', moved, 'into', into_place));
  perform private.refresh_place(into_place);
  if exists (select from public.places p where p.id = place) then perform private.refresh_place(place); end if;
  perform private.put_fix(place, coalesce(was, '{}') || jsonb_build_object('gone_on', current_date, 'merged_into', into_place));
end
$$;

create function public.admin_hide_answer(answer bigint, reason text) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff; c public.contributions; entry bigint;
begin
  select * into c from public.contributions x where x.id = answer for update;
  me := private.staff(true, c.place_id);
  if c.id is null or c.hidden_by is not null then raise exception 'already_done'; end if;
  if coalesce(trim(reason), '') = '' then raise exception 'reason'; end if;
  entry := private.log('hid_answer', c.place_id, c.member_id, reason, '{}');
  update public.contributions x set hidden_by = entry where x.id = answer;
  if c.question = 'notes' then update public.members m set trusted = false where m.id = c.member_id; end if;
  perform private.refresh_question(c.place_id, c.question);
  perform private.tidy_place(c.place_id);
end
$$;

-- What waits for review: notes and added places from members who are new here.
create function public.admin_waiting() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true);
begin
  return jsonb_build_object(
    'notes', (select coalesce(jsonb_agg(x.line), '[]') from (select jsonb_build_object('id', c.id, 'place', private.place_line(c.place_id), 'note', c.note, 'on', c.checked_on, 'at', c.updated_at, 'by', private.person(me, c.member_id, c.trail)) as line
      from public.contributions c join public.places p on p.id = c.place_id
      where c.held and c.hidden_by is null and p.hidden_by is null and not p.held and private.in_area(me, c.place_id) order by c.updated_at limit 100) x),
    'places', case when me.role = 'admin' then (select coalesce(jsonb_agg(x.line), '[]') from (select private.place_line(p.id) || jsonb_build_object('type', p.type, 'description', p.details ->> 'description', 'website', p.details ->> 'website',
      'lon', extensions.st_x(p.location), 'lat', extensions.st_y(p.location), 'at', p.created_at, 'note', (select c.note from public.contributions c where c.place_id = p.id and c.held and c.hidden_by is null limit 1),
      'by', (select private.person(me, c.member_id) from public.place_creators c where c.place_id = p.id)) as line
      from public.places p where p.held and p.hidden_by is null order by p.created_at limit 100) x) else '[]' end);
end
$$;

create function public.admin_approve_note(answer bigint) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff; c public.contributions;
begin
  select * into c from public.contributions x where x.id = answer for update;
  me := private.staff(true, c.place_id);
  if c.id is null or not c.held or c.hidden_by is not null or exists (select from public.places p where p.id = c.place_id and p.held) then raise exception 'already_done'; end if;
  if c.member_id = me.member_id then raise exception 'own_answer'; end if;
  update public.contributions x set held = false where x.id = answer;
  update public.members m set trusted = true where m.id = c.member_id;
  perform private.log('approved_note', c.place_id, c.member_id, null);
  perform private.refresh_question(c.place_id, 'notes');
  perform private.tidy_place(c.place_id);
end
$$;

-- Approving a place also approves the note its creator sent with it.
create function public.admin_approve_place(place text) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare maker uuid;
begin
  perform private.staff();
  select c.member_id into maker from public.place_creators c where c.place_id = place;
  update public.places p set held = false where p.id = place and p.held and p.hidden_by is null;
  if not found then raise exception 'already_done'; end if;
  update public.contributions c set held = false where c.place_id = place and c.member_id is not distinct from maker;
  update public.members m set trusted = true where m.id = maker;
  perform private.log('approved_place', place, maker, null);
  perform private.refresh_place(place);
end
$$;

create function public.admin_block(member uuid, blocked boolean, reason text) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff();
begin
  if coalesce(trim(reason), '') = '' then raise exception 'reason'; end if;
  if member = me.member_id or exists (select from public.staff s where s.member_id = member and s.role = 'admin') then raise exception 'is_staff'; end if;
  update public.members m set blocked = admin_block.blocked, trusted = m.trusted and not admin_block.blocked where m.id = member and m.blocked <> admin_block.blocked;
  if not found then raise exception 'already_done'; end if;
  if blocked then
    delete from public.staff s where s.member_id = member;
    insert into private.blocked_emails (code) select private.email_code(u.email) from auth.users u where u.id = member and u.email is not null on conflict do nothing;
  else
    delete from private.blocked_emails b using auth.users u where u.id = member and b.code = private.email_code(u.email);
  end if;
  perform private.log(case when blocked then 'blocked_member' else 'unblocked_member' end, null, member, reason);
end
$$;

-- Hide everything one member shared, or one deleted account. Undo brings it all back.
create function public.admin_undo_work(member uuid, trail uuid, reason text) returns integer
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare entry bigint; spot text; total integer;
begin
  perform private.staff();
  if coalesce(trim(reason), '') = '' then raise exception 'reason'; end if;
  if num_nonnulls(member, trail) <> 1 then raise exception 'not_valid'; end if;
  entry := private.log('undid_work', null, member, reason, jsonb_build_object('trail', trail));
  update public.contributions c set hidden_by = entry where c.hidden_by is null and (c.member_id = member or c.trail = admin_undo_work.trail);
  get diagnostics total = row_count;
  -- Places they added that nobody else has added to.
  update public.places p set hidden_by = entry from public.place_creators k where k.place_id = p.id and k.member_id = member and p.hidden_by is null
    and not exists (select from public.contributions o where o.place_id = p.id and o.member_id is distinct from member);
  for spot in select c.place_id from public.contributions c where c.hidden_by = entry union select p.id from public.places p where p.hidden_by = entry loop
    perform private.refresh_place(spot);
  end loop;
  perform private.hide_photos(member, entry);
  return total;
end
$$;
-- Filled in by the next file.
create function private.hide_photos(member uuid, entry bigint) returns void language sql set search_path = '' as $$ select $$;

-- For privacy requests and for children under 13. This one can't be undone.
-- Returns the ids of their photos, because the files have to be removed from storage too.
create function public.admin_erase_member(member uuid, reason text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(); spots text[]; spot text; files jsonb;
begin
  if coalesce(trim(reason), '') = '' then raise exception 'reason'; end if;
  if member = me.member_id or exists (select from public.staff s where s.member_id = member and s.role = 'admin') then raise exception 'is_staff'; end if;
  if not exists (select from public.members m where m.id = member) then raise exception 'no_member'; end if;
  select array_agg(distinct c.place_id) into spots from public.contributions c where c.member_id = member;
  perform private.log('erased_member', null, null, reason);
  files := private.erase_photos(member);
  delete from public.places p using public.place_creators k where k.place_id = p.id and k.member_id = member
    and not exists (select from public.contributions o where o.place_id = p.id and o.member_id is distinct from member);
  delete from public.contributions c where c.member_id = member;
  delete from public.answer_history h where h.member_id = member;
  delete from public.reports r where r.member_id = member;
  foreach spot in array coalesce(spots, '{}') loop
    if exists (select from public.places p where p.id = spot) then perform private.refresh_place(spot); end if;
  end loop;
  delete from auth.users u where u.id = member;
  return files;
end
$$;
-- Filled in by the next file.
create function private.erase_photos(member uuid) returns jsonb language sql set search_path = '' as $$ select '[]'::jsonb $$;

-- Put back what an action changed. Later changes to the same place come first.
create function public.admin_undo(entry bigint, reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare l public.admin_log; made bigint; spot text; fix jsonb;
begin
  perform private.staff();
  select * into l from public.admin_log x where x.id = entry for update;
  if l.id is null or l.before is null or l.undone_by is not null then raise exception 'already_done'; end if;
  if l.before ? 'fix' then
    perform private.need_place(l.place_id);
    if exists (select from public.admin_log x where x.place_id = l.place_id and x.id > entry and x.before ? 'fix' and x.undone_by is null) then raise exception 'newer_change'; end if;
    fix := nullif(l.before -> 'fix', 'null');
    if l.action = 'merged_place' then
      update public.contributions c set place_id = l.place_id where c.place_id = l.before ->> 'into' and c.id in (select (x)::bigint from jsonb_array_elements_text(l.before -> 'moved') x)
        and not exists (select from public.contributions o where o.place_id = l.place_id and o.question = c.question and o.member_id = c.member_id);
      perform private.refresh_place(l.before ->> 'into');
    end if;
    perform private.put_fix(l.place_id, fix);
    update public.places p set hidden_by = null where p.id = l.place_id and p.hidden_by = entry;
    if exists (select from public.places p where p.id = l.place_id) then perform private.refresh_place(l.place_id); end if;
  elsif l.action in ('hid_answer', 'undid_work', 'imported', 'hid_photo') then
    perform private.undo_import(entry);
    for spot in
      with back as (update public.contributions c set hidden_by = null where c.hidden_by = entry returning c.place_id),
        shown as (update public.places p set hidden_by = null where p.hidden_by = entry returning p.id)
      select place_id from back union select id from shown loop
      perform private.refresh_place(spot);
    end loop;
  elsif l.action = 'closed_report' then
    update public.reports r set handled_at = null, handled_by = null, outcome = null, note = null where r.id = (l.before ->> 'report')::bigint;
  elsif l.action = 'verified' then
    delete from public.verifications v where v.place_id = l.place_id and v.question = l.before ->> 'question';
    if jsonb_typeof(l.before -> 'was') = 'object' then insert into public.verifications select * from jsonb_populate_record(null::public.verifications, l.before -> 'was'); end if;
    perform private.refresh_place(l.place_id);
  else raise exception 'not_valid';
  end if;
  made := private.log('undid', l.place_id, l.member_id, reason);
  update public.admin_log x set undone_by = made where x.id = entry;
end
$$;
-- Filled in by the file about the exchange.
create function private.undo_import(entry bigint) returns void language sql set search_path = '' as $$ select $$;

/* ---------- Stage 2: review ---------- */

-- Questions where people disagree, or where the last check is over a year old.
create function public.admin_review(kind text, page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true);
begin
  return (select coalesce(jsonb_agg(x.line), '[]') from (
    select jsonb_build_object('place', private.place_line(a.place_id), 'question', a.question, 'answer', a.answer, 'capacity', a.capacity, 'on', a.checked_on, 'verified_on', a.verified_on,
      'given', (select jsonb_agg(jsonb_build_object('id', c.id, 'answer', c.answer, 'capacity', c.capacity, 'on', c.checked_on, 'imported', c.imported, 'by', private.person(me, c.member_id, c.trail)) order by c.checked_on desc)
        from public.contributions c where c.place_id = a.place_id and c.question = a.question and not c.held and c.hidden_by is null)) as line
    from public.place_answers a join public.places p on p.id = a.place_id
    where p.shown and private.in_area(me, a.place_id) and case kind
      when 'conflicts' then exists (select from public.contributions c where c.place_id = a.place_id and c.question = a.question and not c.held and c.hidden_by is null
        and c.answer is distinct from 'unsure' and (c.answer, c.capacity) is distinct from (a.answer, a.capacity)
        and not exists (select from public.verifications v where v.place_id = a.place_id and v.question = a.question and v.made_at >= c.updated_at))
        or exists (select from public.verifications v where v.place_id = a.place_id and v.question = a.question and (v.answer, v.capacity) is distinct from (a.answer, a.capacity))
      when 'old' then a.checked_on < current_date - 365 and a.answer is distinct from 'unsure'
      when 'unverified' then a.verified_on is null and a.answer is distinct from 'unsure'
      else false end
    order by a.checked_on, a.place_id, a.question limit 50 offset greatest(page, 0) * 50) x);
end
$$;

create function public.admin_verify(place text, question text, answer text default null, capacity integer default null) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true, place); was jsonb; day date;
begin
  perform private.need_place(place);
  if me.role <> 'admin' and exists (select from public.contributions c where c.place_id = place and c.question = admin_verify.question and c.member_id = me.member_id) then raise exception 'own_answer'; end if;
  if num_nonnulls(answer, capacity) <> 1 or (question = 'venue_capacity') <> (capacity is not null) or not exists (select from public.rubric_questions q where q.key = question) then raise exception 'not_valid'; end if;
  insert into public.places (id, map_place_id, shown) select m.id, m.id, false from public.map_places m where m.id = place on conflict do nothing;
  select to_jsonb(v) into was from public.verifications v where v.place_id = place and v.question = admin_verify.question;
  -- At least as new as everything it settles.
  select greatest(current_date, max(c.checked_on)) into day from public.contributions c where c.place_id = place and c.question = admin_verify.question and not c.held and c.hidden_by is null;
  insert into public.verifications (place_id, question, answer, capacity, checked_on, made_by) values (place, admin_verify.question, admin_verify.answer, admin_verify.capacity, day, me.member_id)
  on conflict on constraint verifications_pkey do update set answer = excluded.answer, capacity = excluded.capacity, checked_on = excluded.checked_on, made_at = now(), made_by = excluded.made_by;
  perform private.log('verified', place, null, question, jsonb_build_object('question', question, 'was', was));
  perform private.refresh_question(place, question);
  perform private.tidy_place(place);
end
$$;

-- Replaced by the actions above, which can be undone.
drop function private.undo_member(uuid);

/* ---------- Who may call what ---------- */

revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare f text;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.merged_into(text) from public;
grant execute on function public.merged_into(text) to anon, authenticated;
