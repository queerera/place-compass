-- Run on an empty test database after the migrations. Never on the live one.
\set ON_ERROR_STOP on
insert into map_places (id, name, type, icon, address, town, state, location, source)
select 'osm-n' || n, (array['Verità Café','Main Street Books','Joe’s Diner','Harbor Clinic','Town Hall'])[1 + n % 5] || ' ' || n,
  (array['Cafe','Book shop','Restaurant','Clinic','Community center'])[1 + n % 5], (array['cafe','shop','food','clinic','community'])[1 + n % 5],
  n || ' Main St', 'Town ' || n % 900, (array['CT','MA','ME','NH','RI','VT'])[1 + n % 6],
  extensions.st_setsrid(extensions.st_makepoint(-73.5 + 6.5 * random(), 41 + 6 * random()), 4326), 'test'
from generate_series(1, 370000) n;
-- On an empty database the starter places have no public-map twin, so they are still here.
delete from places where id <> 'flynn';
insert into map_places (id, name, type, icon, state, location, source)
select replaces_map_id, 'DUPLICATE', 'x', 'shop', 'VT', location, 'test' from places where id = 'flynn';
insert into places (id, map_place_id) values ('osm-n5', 'osm-n5');
insert into place_answers values ('osm-n5', 'step_free_entrance', 'yes', null, '2026-12-30'), ('osm-n5', 'venue_capacity', null, 80, '2026-12-29');
analyze;

set role anon;
do $$
declare r record; n int;
begin
  select * into r from search_places('verita cafe 370000'); assert r.id = 'osm-n370000' and r.total = 1, 'accents';
  select * into r from search_places('joe''s diner 2'); assert r.name like 'Joe’s Diner 2%', 'quotes';
  select count(*), max(total) into r from search_places('main st', 1); assert r.count = 40 and r.max > 300000, 'paging';
  select * into r from search_places('main st'); assert r.name like 'Main Street%', 'names first';
  select array_agg(d) into r from (select extensions.st_distancesphere(extensions.st_makepoint(lon, lat), extensions.st_makepoint(-73.2, 44.5)) d
    from search_places('harbor clinic', 0, -73.2, 44.5)) x;
  assert r.array_agg = (select array_agg(d order by d) from unnest(r.array_agg) d) and r.array_agg[40] < 50000, 'nearest first';
  select * into r from search_places('main st', 0, -73.2, 44.5); assert r.name like 'Main Street%', 'names before distance';
  assert not exists (select from search_places('%%')), 'wildcards are plain text';
  assert not exists (select from search_places('DUPLICATE')), 'replaced places are hidden';
  select * into r from get_place('osm-n5');
  assert r.checks = '{"answers":{"step_free_entrance":"yes"},"dates":{"step_free_entrance":"2026-12-30","venue_capacity":"2026-12-29"},"capacity":80,"verified":{},"imported":[]}', r.checks;
  select count(*) into n from community_places_in_view(-180, -90, 180, 90); assert n = 2, 'community places';
  select count(*) into n from map_places_in_view(-73.3, 44.4, -73.1, 44.5); assert n between 100 and 1000, 'in view ' || n;
  assert not exists (select from map_places_in_view(-73.22, 44.47, -73.2, 44.49) where name = 'DUPLICATE'), 'no double pin';
  begin insert into places (id, map_place_id) values ('osm-n6', 'osm-n6'); assert false, 'anon could write'; exception when insufficient_privilege then null; end;
  begin delete from place_answers; assert false, 'anon could delete'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  begin delete from map_places where id = 'osm-n5'; assert false, 'lost a place with answers'; exception when foreign_key_violation then null; end;
  begin insert into places (id, map_place_id, name) values ('osm-n7', 'osm-n7', 'Copied'); assert false, 'copied a name'; exception when check_violation then null; end;
end $$;
\timing on
set role anon;
select count(*) from search_places('harbor clinic');
select count(*) from search_places('main st');
select count(*) from search_places('jo');
select count(*) from search_places('nothing like this');
select count(*) from map_places_in_view(-73.22, 44.47, -73.2, 44.49);
select count(*) from community_places_in_view(-74, 41, -66, 48);
