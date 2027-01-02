-- Passing access facts to and from Queer Era, by file. The two databases never touch.
-- Only places that both sides already have are matched, and the list of matches is private.

create table public.exchange_matches (
  -- Queer Era's own id for the place.
  ref text primary key check (length(ref) between 1 and 100),
  place_id text not null unique,
  matched_at timestamptz not null default now()
);
alter table public.exchange_matches enable row level security;
revoke all on public.exchange_matches from anon, authenticated;
alter table public.contributions add column import_entry bigint references public.admin_log (id);
create index contributions_import on public.contributions (import_entry) where import_entry is not null;

-- Shelter answers never cross, because some shelters keep their location private.
create function private.may_cross(question text) returns boolean language sql immutable set search_path = ''
as $$ select question not in ('onsite_housing', 'notes') $$;

-- For each place in the file: the place here it was matched to before, or the likeliest one close by.
--   given: [{"ref": "…", "name": "…", "lon": …, "lat": …}]. Nothing is kept.
create function public.admin_exchange_match(given jsonb) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
begin
  perform private.staff();
  if jsonb_typeof(given) is distinct from 'array' or jsonb_array_length(given) > 100 then raise exception 'not_valid'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('ref', g.ref, 'known', x.place_id is not null, 'place', case when coalesce(x.place_id, near.id) is not null then private.place_line(coalesce(x.place_id, near.id)) end, 'meters', round(near.away))), '[]')
    from jsonb_to_recordset(given) g (ref text, name text, lon float8, lat float8)
    left join public.exchange_matches x on x.ref = g.ref
    cross join lateral (select extensions.st_setsrid(extensions.st_makepoint(g.lon, g.lat), 4326) as at) spot
    left join lateral (
      select c.id, c.away from (
        (select m.id, m.name, extensions.st_distancesphere(m.location, spot.at) as away from public.map_places m
          where m.gone_on is null and m.location operator(extensions.&&) extensions.st_expand(spot.at, 0.003))
        union all
        (select p.id, p.name, extensions.st_distancesphere(p.location, spot.at) from public.places p
          where p.map_place_id is null and p.shown and p.gone_on is null and p.location operator(extensions.&&) extensions.st_expand(spot.at, 0.003))) c
      where c.away < 200 and extensions.similarity(public.plain_text(c.name), public.plain_text(g.name)) > 0.45
      order by extensions.similarity(public.plain_text(c.name), public.plain_text(g.name)) desc, c.away limit 1) near on x.place_id is null);
end
$$;

-- given: [{"ref": "…", "place": "…", "answers": {"step_free_entrance": {"answer": "yes", "on": "2026-12-01"}}}]
create function public.admin_exchange_import(given jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare entry bigint; item record; a record; places integer := 0; total integer := 0; fresh boolean;
begin
  perform private.staff();
  if jsonb_typeof(given) is distinct from 'array' or jsonb_array_length(given) not between 1 and 500 then raise exception 'not_valid'; end if;
  entry := private.log('imported', null, null, null, '{}');
  for item in select * from jsonb_to_recordset(given) g (ref text, place text, answers jsonb) loop
    perform private.need_place(item.place);
    if exists (select from public.places p where p.id = item.place and not p.shown and (p.held or p.hidden_by is not null))
      or exists (select from public.place_fixes f where f.place_id = item.place and (f.hidden_by is not null or f.merged_into is not null)) then continue; end if;
    insert into public.exchange_matches (ref, place_id) values (item.ref, item.place) on conflict (ref) do update set place_id = excluded.place_id;
    insert into public.places (id, map_place_id, shown) select m.id, m.id, false from public.map_places m where m.id = item.place on conflict do nothing;
    fresh := false;
    for a in select e.key, e.value from jsonb_each(item.answers) e where private.may_cross(e.key) and exists (select from public.rubric_questions q where q.key = e.key) loop
      if (a.value ->> 'on')::date is null or (a.value ->> 'on')::date > current_date + 1 then continue; end if;
      -- The one imported before makes room, and comes back if this import is undone.
      update public.contributions c set hidden_by = entry where c.place_id = item.place and c.question = a.key and c.imported and c.hidden_by is null;
      insert into public.contributions (place_id, question, answer, capacity, checked_on, imported, import_entry)
      values (item.place, a.key, a.value ->> 'answer', (a.value ->> 'capacity')::integer, (a.value ->> 'on')::date, true, entry);
      total := total + 1;
      fresh := true;
    end loop;
    places := places + fresh::integer;
    perform private.refresh_place(item.place);
  end loop;
  update public.admin_log l set reason = places || ' places, ' || total || ' answers from Queer Era' where l.id = entry;
  return jsonb_build_object('places', places, 'answers', total);
end
$$;

create or replace function private.undo_import(entry bigint) returns void
language plpgsql set search_path = ''
as $$
declare spots text[]; spot text;
begin
  with gone as (delete from public.contributions c where c.import_entry = entry returning c.place_id) select array_agg(distinct gone.place_id) into spots from gone;
  foreach spot in array coalesce(spots, '{}') loop perform private.refresh_place(spot); end loop;
end
$$;

-- Verified answers for the places both sides have, as Queer Era names them. Never what came
-- from Queer Era in the first place, and nothing from OpenStreetMap.
create function public.admin_exchange_export() returns jsonb
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare file jsonb;
begin
  perform private.staff();
  select coalesce(jsonb_agg(jsonb_build_object('ref', x.ref, 'answers', x.answers) order by x.ref), '[]') into file from (
    select e.ref, jsonb_object_agg(a.question, jsonb_strip_nulls(jsonb_build_object('answer', a.answer, 'capacity', a.capacity, 'on', a.verified_on))) as answers
    from public.exchange_matches e join public.places p on p.id = e.place_id and p.shown join public.place_answers a on a.place_id = p.id
    where a.verified_on is not null and not a.imported and private.may_cross(a.question) group by e.ref) x;
  perform private.log('exported', null, null, jsonb_array_length(file) || ' places for Queer Era');
  return file;
end
$$;

create function public.admin_exchange() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
begin
  perform private.staff();
  return jsonb_build_object('matches', (select count(*) from public.exchange_matches),
    'log', (select coalesce(jsonb_agg(x.line), '[]') from (select jsonb_build_object('id', l.id, 'at', l.at, 'action', l.action, 'reason', l.reason, 'undone', l.undone_by is not null, 'can_undo', l.before is not null and l.undone_by is null, 'actor', coalesce(private.who(l.actor), 'A deleted account')) as line
      from public.admin_log l where l.action in ('imported', 'exported') order by l.id desc limit 20) x));
end
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare f text;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_exchange%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
