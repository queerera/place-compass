-- Search with the nearest places first. Name matches still come before the rest.
-- All four inputs are required here, so calls with only query and page keep
-- going to the other search_places, which has no point and sorts by name.
create function public.search_places(query text, page integer, near_lon float8, near_lat float8)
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
        where p.map_place_id is null and p.search_text like $1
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
revoke execute on function public.search_places(text, integer, float8, float8) from public;
grant execute on function public.search_places(text, integer, float8, float8) to anon, authenticated, service_role;

create or replace function public.search_places(query text, page integer default 0)
returns table (id text, name text, type text, icon text, address text, town text, state text, lon float8, lat float8,
  notes text, checks jsonb, total bigint)
language sql stable set search_path = ''
as $$ select * from public.search_places(query, page, null, null) $$;
