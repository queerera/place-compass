-- Run on an empty test database after the migrations. Never on the live one.
\set ON_ERROR_STOP on
-- The starter places have no public-map twin on an empty database, so they are still here.
delete from places;
insert into map_places (id, name, type, icon, address, town, state, location, source)
select 'osm-n' || n, 'Cafe ' || n, 'Cafe', 'cafe', n || ' Main St', 'Burlington', 'VT', extensions.st_setsrid(extensions.st_makepoint(-73.2 + n * 0.0001, 44.47), 4326), 'test'
from generate_series(1, 200) n;
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');

create function pg_temp.fails(command text, wanted text) returns void language plpgsql as $$
begin
  begin execute command; exception when others then
    if sqlerrm not like '%' || wanted || '%' then raise exception 'wrong error for %: %', command, sqlerrm; end if;
    return;
  end;
  raise exception 'should have failed: %', command;
end $$;
create function pg_temp.be(who text) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || who)::text, false) $$;

-- Signed out: read only.
set role anon;
select pg_temp.fails($$select share_place('osm-n1', '{}')$$, 'permission denied');
select pg_temp.fails($$select my_activity()$$, 'permission denied');
select pg_temp.fails($$select * from contributions$$, 'permission denied');
select pg_temp.fails($$select * from members$$, 'permission denied');
select pg_temp.fails($$select private.undo_member(null)$$, 'permission denied');
select pg_temp.fails($$insert into place_answers values ('osm-n1', 'elevator', 'yes', null, '2026-12-30')$$, 'permission denied');
do $$ begin assert shared_places() = '[]'; end $$;

set role authenticated;
select pg_temp.be('a');
select pg_temp.fails($$select share_place('osm-n1', '{}')$$, 'sign_in');
select join_place_compass('2026-12-30');
select pg_temp.fails($$select * from contributions$$, 'permission denied');
select pg_temp.fails($$select * from place_creators$$, 'permission denied');
select pg_temp.fails($$update members set blocked = false$$, 'permission denied');
select pg_temp.fails($$select private.undo_member(null)$$, 'permission denied');
select pg_temp.fails($$select share_place('osm-n999', '{"step_free_entrance": {"answer": "yes", "on": "2026-12-20"}}')$$, 'no_place');
select pg_temp.fails($$select share_place('osm-n1', '{"nonsense": {"answer": "yes", "on": "2026-12-20"}}')$$, 'not_valid');
select pg_temp.fails($$select share_place('osm-n1', '{"step_free_entrance": {"answer": "maybe", "on": "2026-12-20"}}')$$, 'check');
select pg_temp.fails($$select share_place('osm-n1', '{"step_free_entrance": {"answer": "yes", "on": "2099-01-01"}}')$$, 'not_valid');
select pg_temp.fails($$select share_place('osm-n1', '{"notes": {"answer": "yes", "on": "2026-12-20"}}')$$, 'check');
do $$ declare r jsonb; begin
  assert shared_places() = '[]', 'failed tries leave nothing';
  r := share_place('osm-n1', '{"step_free_entrance": {"answer": "yes", "on": "2026-12-20"}, "venue_capacity": {"capacity": 80, "on": "2026-12-20"}, "notes": {"note": " Ramp at the side ", "on": "2026-12-20"}}');
  assert r #>> '{checks,answers,step_free_entrance}' = 'yes' and r #>> '{checks,capacity}' = '80' and r ->> 'notes' = 'Ramp at the side' and r ->> 'name' = 'Cafe 1', r;
  assert (select name is null and id = map_place_id from places where id = 'osm-n1'), 'no name copied';
end $$;

select pg_temp.be('b');
select join_place_compass('2026-12-30');
do $$ declare r jsonb; begin
  r := share_place('osm-n1', '{"step_free_entrance": {"answer": "no", "on": "2026-12-10"}}');
  assert r #>> '{checks,answers,step_free_entrance}' = 'yes', 'an older check does not win';
  r := share_place('osm-n1', '{"step_free_entrance": {"answer": "unsure", "on": "2026-12-25"}}');
  assert r #>> '{checks,answers,step_free_entrance}' = 'yes', 'unsure does not win';
  r := share_place('osm-n1', '{"step_free_entrance": {"answer": "no", "on": "2026-12-25"}}');
  assert r #>> '{checks,answers,step_free_entrance}' = 'no' and r #>> '{checks,dates,step_free_entrance}' = '2026-12-25', 'a newer check wins';
  assert my_activity() #> '{checks,osm-n1,answers}' = '{"step_free_entrance": "no"}', my_activity();
  r := share_place('osm-n1', '{"step_free_entrance": null}');
  assert r #>> '{checks,answers,step_free_entrance}' = 'yes', 'taking an answer back shows the earlier one';
end $$;

-- New places.
select pg_temp.be('a');
create temp table given as select '{"name": "Test Cafe", "description": "Made up", "address": "1 Test St, Burlington, VT", "lon": -73.2, "lat": 44.471, "categories": ["Cafe", "Bar"], "icon": "cafe", "hours": {}, "social": {}, "alwaysOpen": true, "website": "", "alignment": "queer_owned"}'::jsonb as about;
do $$ declare r jsonb; g jsonb := (select about from given); begin
  r := share_place('pc-0000000a', '{"has_restrooms": {"answer": "yes", "on": "2026-12-20"}}', g);
  assert r ->> 'type' = 'Cafe, Bar' and r ->> 'state' = 'VT' and r #>> '{details,description}' = 'Made up' and not r -> 'details' ? 'alignment' and not r -> 'details' ? 'website', r;
  r := share_place('pc-0000000a', '{}', g || '{"name": "Better Cafe"}'); assert r ->> 'name' = 'Better Cafe';
  assert my_activity() -> 'added' = '["pc-0000000a"]';
  perform pg_temp.fails(format('select share_place(''pc-0000000b'', ''{}'', %L)', g || '{"lon": -100}'), 'outside');
  perform pg_temp.fails(format('select share_place(''pc-0000000b'', ''{}'', %L)', g || '{"name": " "}'), 'not_valid');
  perform pg_temp.fails(format('select share_place(''pc-0000000b'', ''{}'', %L)', g || '{"icon": "x"}'), 'check');
  perform pg_temp.fails('select share_place(''pc-0000000b'', ''{}'')', 'no_place');
  assert (select total from search_places('better cafe', 0, -73.2, 44.47) limit 1) = 1, 'found by search';
end $$;
select pg_temp.be('b');
do $$ declare g jsonb := (select about from given); begin
  perform pg_temp.fails(format('select share_place(''pc-0000000a'', ''{}'', %L)', g), 'not_yours');
  perform pg_temp.fails('select remove_my_place(''pc-0000000a'')', 'not_yours');
  perform share_place('pc-0000000a', '{"stair_free_internal": {"answer": "no", "on": "2026-12-20"}}');
end $$;
select pg_temp.be('a');
select pg_temp.fails($$select remove_my_place('pc-0000000a')$$, 'others_added');
select pg_temp.be('b');
select share_place('pc-0000000a', '{"stair_free_internal": null}');
select pg_temp.be('a');
select remove_my_place('pc-0000000a');
do $$ begin assert jsonb_array_length(shared_places()) = 1; end $$;

-- Reports.
select pg_temp.be('b');
select report_place('osm-n120', 'closed');
select report_place('osm-n120', 'closed', ' Windows are boarded up ');
select pg_temp.fails($$select report_place('osm-n999', 'closed')$$, 'no_place');
select pg_temp.fails($$select report_place('osm-n120', 'rude')$$, 'check');
select pg_temp.fails($$select report_place('osm-n120', 'other', ' ')$$, 'not_valid');
select pg_temp.fails($$select * from reports$$, 'permission denied');
reset role;
do $$ begin assert (select array_agg(details) from reports) = array['Windows are boarded up'], 'one report'; end $$;
set role anon;
select pg_temp.fails($$select report_place('osm-n120', 'closed')$$, 'permission denied');
set role authenticated;

-- Limits.
select pg_temp.be('c');
select join_place_compass('2026-12-30');
do $$ begin
  for n in 2..101 loop perform share_place('osm-n' || n, '{"has_restrooms": {"answer": "yes", "on": "2026-12-20"}}'); end loop;
  perform pg_temp.fails($q$select share_place('osm-n150', '{"has_restrooms": {"answer": "yes", "on": "2026-12-20"}}')$q$, 'too_many');
end $$;

-- Undoing one person's work leaves the rest alone, and blocks them.
reset role;
select private.undo_member('00000000-0000-0000-0000-00000000000c');
do $$ begin assert (select count(*) from places) = (select count(*) from places where id = 'osm-n1' or map_place_id is null) and exists (select from places where id = 'osm-n1'), 'undo'; end $$;
set role authenticated;
select pg_temp.fails($$select share_place('osm-n1', '{}')$$, 'blocked');
select join_place_compass('2027-01-01');
select pg_temp.fails($$select share_place('osm-n1', '{}')$$, 'blocked');

-- Deleting an account keeps the answers, with nobody attached.
select pg_temp.be('a');
select delete_my_account();
select pg_temp.fails($$select share_place('osm-n1', '{}')$$, 'sign_in');
reset role;
do $$ begin
  assert (select count(*) from contributions where member_id is null) = 3, 'kept';
  assert (select answer from place_answers where place_id = 'osm-n1' and question = 'step_free_entrance') = 'yes';
  assert not exists (select from members where id::text like '%a');
end $$;
