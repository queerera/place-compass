-- Places, answers and search. Reading is public. Nobody can write through the
-- API yet: that comes with accounts.

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Lowercase without accents or curly quotes, like plain() in src/lib/places.ts.
create function public.plain_text(value text) returns text
language sql immutable strict parallel safe set search_path = ''
as $$ select lower(extensions.unaccent('extensions.unaccent'::regdictionary, value)) $$;

-- The 56 questions, copied from src/data/rubric.json.
create table public.rubric_questions (
  key text primary key,
  section text not null,
  label text not null,
  help text not null,
  sort smallint not null unique
);

-- The public-map list, built from OpenStreetMap and Overture Maps. It is under
-- the Open Database License, so it stays in its own table and is never copied
-- into the other tables or into Queer Era.
create table public.map_places (
  id text primary key check (id ~ '^(osm-[nwr][0-9]+|ov-[0-9a-f-]{36})$'),
  name text not null check (name <> ''),
  type text not null,
  icon text not null check (icon in ('cafe', 'food', 'shop', 'arts', 'library', 'park', 'clinic', 'community', 'transit')),
  address text not null default '',
  town text not null default '',
  state text not null check (state in ('CT', 'MA', 'ME', 'NH', 'RI', 'VT')),
  location extensions.geometry(point, 4326) not null,
  source text not null,
  -- Set, instead of deleting the row, when a rebuilt list no longer has it.
  gone_on date,
  search_text text generated always as (public.plain_text(name || ' ' || type || ' ' || address || ' ' || town)) stored
);
comment on table public.map_places is '© OpenStreetMap contributors and Overture Maps Foundation, Open Database License 1.0';
create index map_places_location on public.map_places using gist (location) where gone_on is null;
create index map_places_search on public.map_places using gin (search_text extensions.gin_trgm_ops);

-- Place Compass's own places, plus a bare row for each public-map place that
-- people have added something to. A bare row holds the id only.
create table public.places (
  id text primary key,
  map_place_id text unique references public.map_places (id) on delete restrict,
  -- For a hand-picked place: the public-map entry it stands in for.
  replaces_map_id text unique,
  name text,
  type text,
  icon text check (icon in ('cafe', 'food', 'shop', 'arts', 'library', 'park', 'clinic', 'community', 'transit')),
  address text,
  town text,
  state text check (state in ('CT', 'MA', 'ME', 'NH', 'RI', 'VT')),
  location extensions.geometry(point, 4326),
  notes text,
  created_at timestamptz not null default now(),
  search_text text generated always as (public.plain_text(name || ' ' || type || ' ' || address || ' ' || town)) stored,
  check (case when map_place_id is null
    then id !~ '^(osm|ov)-' and num_nonnulls(name, type, icon, address, town, state, location) = 7 and name <> ''
    else id = map_place_id and num_nonnulls(replaces_map_id, name, type, icon, address, town, state, location) = 0
  end)
);
create index places_location on public.places using gist (location);

create table public.place_answers (
  place_id text not null references public.places (id) on delete cascade,
  question text not null references public.rubric_questions (key),
  answer text check (answer in ('yes', 'no', 'sometimes', 'unsure')),
  capacity integer check (capacity > 0),
  checked_on date not null,
  primary key (place_id, question),
  -- Venue capacity is a number. Every other question has an answer.
  check (case when question = 'venue_capacity'
    then capacity is not null and answer is null
    else capacity is null and answer is not null end)
);
create index place_answers_question on public.place_answers (question);

alter table public.rubric_questions enable row level security;
alter table public.map_places enable row level security;
alter table public.places enable row level security;
alter table public.place_answers enable row level security;
create policy "Anyone can read" on public.rubric_questions for select to anon, authenticated using (true);
create policy "Anyone can read" on public.map_places for select to anon, authenticated using (true);
create policy "Anyone can read" on public.places for select to anon, authenticated using (true);
create policy "Anyone can read" on public.place_answers for select to anon, authenticated using (true);
revoke all on public.rubric_questions, public.map_places, public.places, public.place_answers from anon, authenticated;
grant select on public.rubric_questions, public.map_places, public.places, public.place_answers to anon, authenticated;
grant all on public.rubric_questions, public.map_places, public.places, public.place_answers to service_role;

-- One shape for every place, wherever its name and location are kept.
create view public.community_places with (security_invoker = true) as
select p.id,
  coalesce(p.name, m.name) as name,
  coalesce(p.type, m.type) as type,
  coalesce(p.icon, m.icon) as icon,
  coalesce(p.address, m.address) as address,
  coalesce(p.town, m.town) as town,
  coalesce(p.state, m.state) as state,
  coalesce(p.location, m.location) as location,
  p.notes,
  m.gone_on
from public.places p left join public.map_places m on m.id = p.map_place_id;
revoke all on public.community_places from anon, authenticated;
grant select on public.community_places to anon, authenticated, service_role;

create function public.place_checks(place text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'answers', coalesce(jsonb_object_agg(question, answer) filter (where answer is not null), '{}'),
    'dates', coalesce(jsonb_object_agg(question, checked_on), '{}'),
    'capacity', max(capacity))
  from public.place_answers where place_id = place
$$;

-- Places nobody has added to, for a map that is zoomed in.
create function public.map_places_in_view(west float8, south float8, east float8, north float8)
returns table (id text, name text, type text, icon text, address text, town text, state text, lon float8, lat float8)
language sql stable set search_path = ''
as $$
  select m.id, m.name, m.type, m.icon, m.address, m.town, m.state,
    extensions.st_x(m.location), extensions.st_y(m.location)
  from public.map_places m
  where m.gone_on is null
    and m.location operator(extensions.&&) extensions.st_makeenvelope(west, south, east, north, 4326)
    and not exists (select from public.places p where p.map_place_id = m.id)
    and not exists (select from public.places p where p.replaces_map_id = m.id)
  limit 1000
$$;

-- Hand-picked places and places with community data, at any zoom.
create function public.community_places_in_view(west float8, south float8, east float8, north float8)
returns table (id text, name text, type text, icon text, address text, town text, state text, lon float8, lat float8,
  notes text, gone_on date, checks jsonb)
language sql stable set search_path = ''
as $$
  select c.id, c.name, c.type, c.icon, c.address, c.town, c.state,
    extensions.st_x(c.location), extensions.st_y(c.location), c.notes, c.gone_on, public.place_checks(c.id)
  from public.community_places c
  where c.location operator(extensions.&&) extensions.st_makeenvelope(west, south, east, north, 4326)
$$;

create function public.get_place(place_id text)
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
  where m.id = place_id and not exists (select from public.places p where p.id = place_id)
$$;

-- Name matches come first. Pages start at 0 and hold 40 places.
create function public.search_places(query text, page integer default 0)
returns table (id text, name text, type text, icon text, address text, town text, state text, lon float8, lat float8,
  notes text, checks jsonb, total bigint)
language plpgsql stable set search_path = ''
as $$
declare
  wanted text := public.plain_text(trim(query));
  pattern text;
begin
  if wanted is null or length(wanted) < 2 or page < 0 then return; end if;
  pattern := '%' || replace(replace(replace(wanted, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  -- Plan for this search text, so the text index is used.
  return query execute $q$
    with found as (
      select p.id, p.name, p.location, true as ours from public.places p
        where p.map_place_id is null and p.search_text like $1
      union all
      select m.id, m.name, m.location, exists (select from public.places p where p.map_place_id = m.id)
        from public.map_places m
        where m.gone_on is null and m.search_text like $1
          and not exists (select from public.places p where p.replaces_map_id = m.id)
    ), one_page as (
      select f.id, f.ours, count(*) over () as total,
        row_number() over (order by public.plain_text(f.name) like $1 desc, f.name, f.id) as place_in_list
      from found f order by place_in_list limit 40 offset $2::bigint * 40
    )
    select g.id, g.name, g.type, g.icon, g.address, g.town, g.state, g.lon, g.lat, g.notes, g.checks, o.total
    from one_page o cross join lateral public.get_place(o.id) g
    order by o.place_in_list
  $q$ using pattern, page;
end
$$;

revoke execute on all functions in schema public from public;
grant execute on function public.plain_text, public.place_checks, public.map_places_in_view,
  public.community_places_in_view, public.get_place, public.search_places to anon, authenticated, service_role;
