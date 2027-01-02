-- The admin area. Run on an empty test database after the migrations. Never on the live one.
\set ON_ERROR_STOP on
delete from places;
insert into map_places (id, name, type, icon, address, town, state, location, source)
select 'osm-n' || n, 'Cafe ' || n, 'Cafe', 'cafe', n || ' Main St', 'Burlington', 'VT', extensions.st_setsrid(extensions.st_makepoint(-73.2 + n * 0.0001, 44.47), 4326), 'test'
from generate_series(1, 50) n;
insert into map_places (id, name, type, icon, address, town, state, location, source)
values ('osm-n900', 'Far Cafe', 'Cafe', 'cafe', '1 Far St', 'Boston', 'MA', extensions.st_setsrid(extensions.st_makepoint(-71.06, 42.36), 4326), 'test');
-- a: admin. b: leader in Burlington. c, d, e: members.
insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000000' || who)::uuid, who || '@example.com' from unnest('{a,b,c,d,e,f}'::text[]) who;

create function pg_temp.fails(command text, wanted text) returns void language plpgsql as $$
begin
  begin execute command; exception when others then
    if sqlerrm not like '%' || wanted || '%' then raise exception 'wrong error for %: %', command, sqlerrm; end if;
    return;
  end;
  raise exception 'should have failed: %', command;
end $$;
create function pg_temp.id(who text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || who)::uuid $$;
create function pg_temp.be(who text, aal text default 'aal2') returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(who), 'aal', aal)::text, false) $$;
create function pg_temp.yes(question text, answer text default 'yes', day date default current_date) returns jsonb language sql as
$$ select jsonb_build_object(question, jsonb_build_object('answer', answer, 'on', day)) $$;
create function pg_temp.note(words text) returns jsonb language sql as $$ select jsonb_build_object('notes', jsonb_build_object('note', words, 'on', current_date)) $$;
create function pg_temp.shown(place text, question text) returns text language sql as $$ select a.answer || case when a.verified_on is null then '' else '!' end from place_answers a where a.place_id = place and a.question = shown.question $$;
create function pg_temp.entry(action text) returns bigint language sql security definer as $$ select max(id) from admin_log l where l.action = entry.action $$;
create temp table given as select '{"name": "New Cafe", "description": "Made up", "address": "1 Test St, Burlington, VT", "lon": -73.2, "lat": 44.471, "categories": ["Cafe"], "icon": "cafe"}'::jsonb as about;
grant select on given to public;

set role authenticated;
do $$ declare who text; begin foreach who in array '{a,b,c,d,e}'::text[] loop perform pg_temp.be(who); perform join_place_compass('2026-12-30'); end loop; end $$;

-- Nobody gets in without a role, and an admin not without the second step.
select pg_temp.be('a');
do $$ declare f record; begin
  assert admin_me() is null;
  for f in select p.oid, p.proname, p.pronargs, p.pronargdefaults from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%' and p.proname <> 'admin_me' loop
    perform pg_temp.fails('select public.' || f.proname || '(' || (select coalesce(string_agg('null::' || format_type(t, null), ', '), '') from unnest((select proargtypes::oid[] from pg_proc where oid = f.oid)) t) || ')', 'staff_only');
  end loop;
  perform pg_temp.fails('select * from staff', 'permission denied');
  perform pg_temp.fails('select * from admin_log', 'permission denied');
  perform pg_temp.fails('select * from place_fixes', 'permission denied');
  perform pg_temp.fails('select * from exchange_matches', 'permission denied');
  perform pg_temp.fails('select * from leader_requests', 'permission denied');
  perform pg_temp.fails('select * from points', 'permission denied');
  perform pg_temp.fails('select member_id from photos', 'permission denied');
end $$;
set role anon;
select pg_temp.fails('select admin_home()', 'permission denied');
reset role;
insert into staff (member_id, role) values (pg_temp.id('a'), 'admin');
set role authenticated;
select pg_temp.be('a', 'aal1');
do $$ begin
  assert (admin_me() ->> 'second_step')::boolean;
  perform pg_temp.fails('select admin_home()', 'second_step');
  perform pg_temp.fails('select admin_see_email(pg_temp.id(''c''), ''x'')', 'second_step');
end $$;

-- A new member's notes and places wait. Their yes and no answers don't.
select pg_temp.be('c');
do $$ declare r jsonb; begin
  r := share_place('osm-n1', pg_temp.yes('step_free_entrance') || pg_temp.note('Ring the bell'));
  assert r #>> '{checks,answers,step_free_entrance}' = 'yes' and r ->> 'notes' is null, r;
  r := share_place('pc-0000000c', pg_temp.yes('has_restrooms'), (select about from given));
  assert (r ->> 'waiting')::boolean, r;
  assert my_activity() #>> '{waiting,0,id}' = 'pc-0000000c' and my_activity() -> 'waiting_notes' = '["osm-n1"]', my_activity();
end $$;
select pg_temp.be('d');
do $$ begin
  assert jsonb_array_length(shared_places()) = 1 and shared_places('pc-0000000c') = '[]', shared_places();
  assert not exists (select from places where id = 'pc-0000000c') and not exists (select from place_answers where place_id = 'pc-0000000c'), 'not in the tables either';
  perform pg_temp.fails('select share_place(''pc-0000000c'', pg_temp.yes(''elevator_access''))', 'no_place');
end $$;
select pg_temp.be('a');
do $$ declare w jsonb := admin_waiting(); begin
  assert w #>> '{notes,0,note}' = 'Ring the bell' and w #>> '{places,0,name}' = 'New Cafe' and w #>> '{places,0,by,name}' is not null, w;
  assert admin_home() ->> 'notes' = '1' and admin_home() ->> 'places' = '1';
  perform admin_approve_place('pc-0000000c');
  perform pg_temp.fails('select admin_approve_place(''pc-0000000c'')', 'already_done');
  assert jsonb_array_length(shared_places()) = 2;
  perform admin_approve_note((w #>> '{notes,0,id}')::bigint);
  assert shared_places('osm-n1') #>> '{0,notes}' = 'Ring the bell';
end $$;
select pg_temp.be('c');
do $$ begin assert share_place('osm-n2', pg_temp.note('Ramp at the side')) ->> 'notes' = 'Ramp at the side', 'approved once, trusted after'; end $$;

-- Hiding one answer, and undoing that.
select pg_temp.be('a');
do $$ declare it bigint; begin
  select (g ->> 'id')::bigint into it from jsonb_array_elements(admin_place('osm-n1') -> 'given') g where g ->> 'question' = 'step_free_entrance';
  perform pg_temp.fails(format('select admin_hide_answer(%s, '' '')', it), 'reason');
  perform admin_hide_answer(it, 'Not true');
  assert pg_temp.shown('osm-n1', 'step_free_entrance') is null;
  perform pg_temp.fails(format('select admin_hide_answer(%s, ''x'')', it), 'already_done');
end $$;
select pg_temp.be('c');
do $$ begin
  perform share_place('osm-n1', pg_temp.yes('step_free_entrance'));
  assert pg_temp.shown('osm-n1', 'step_free_entrance') is null, 'sending the same again does not bring it back';
end $$;
select pg_temp.be('a');
select admin_undo(pg_temp.entry('hid_answer'));
do $$ begin
  assert pg_temp.shown('osm-n1', 'step_free_entrance') = 'yes';
  perform pg_temp.fails('select admin_undo(pg_temp.entry(''hid_answer''))', 'already_done');
end $$;

-- Corrections stay when the list is loaded again, and can be undone in order.
select admin_correct_place('osm-n3', '{"name": "Cafe Three", "lon": -73.19, "lat": 44.48}', 'New sign');
select admin_close_place('osm-n3', current_date, 'Boarded up');
do $$ begin
  assert (select total from search_places('cafe three', 0, -73.2, 44.47) limit 1) is null, 'closed places are not found';
  assert (select name || gone_on from get_place('osm-n3')) = 'Cafe Three' || current_date;
  perform pg_temp.fails('select admin_undo(pg_temp.entry(''corrected_place''))', 'newer_change');
  perform admin_undo(pg_temp.entry('closed_place'));
  assert (select total from search_places('cafe three', 0, -73.2, 44.47) limit 1) = 1;
end $$;
reset role;
update map_places set name = 'Cafe 3 from a newer list', address = '33 Main St' where id = 'osm-n3';
insert into map_places (id, name, type, icon, address, town, state, location, source) values ('osm-n3', 'Cafe 3 again', 'Cafe', 'cafe', '34 Main St', 'Burlington', 'VT', extensions.st_setsrid(extensions.st_makepoint(-73.2, 44.47), 4326), 'test')
  on conflict (id) do update set name = excluded.name, address = excluded.address, location = excluded.location, gone_on = null;
do $$ begin assert (select name || address || round(extensions.st_x(location)::numeric, 2) from map_places where id = 'osm-n3') = 'Cafe Three34 Main St-73.19', (select name || address from map_places where id = 'osm-n3'); end $$;
set role authenticated;
select admin_undo(pg_temp.entry('corrected_place'));
do $$ begin
  assert (select name || address || lon from get_place('osm-n3')) = 'Cafe 3 again34 Main St-73.2', 'back to what the newer list says';
  perform pg_temp.fails('select admin_correct_place(''osm-n3'', ''{"icon": "x"}'')', 'not_valid');
  perform pg_temp.fails('select admin_correct_place(''osm-n3'', ''{}'')', 'not_valid');
  perform pg_temp.fails('select admin_correct_place(''osm-n999'', ''{"name": "x"}'')', 'no_place');
  perform admin_correct_place('pc-0000000c', '{"name": "Newer Cafe"}');
  assert shared_places('pc-0000000c') #>> '{0,name}' = 'Newer Cafe';
end $$;

-- A hidden place is gone from everything people can read.
do $$ begin
  perform pg_temp.fails('select admin_hide_place(''osm-n2'', '''')', 'reason');
  perform admin_hide_place('osm-n2', 'Someone''s home');
  assert not exists (select from get_place('osm-n2')) and shared_places('osm-n2') = '[]';
  assert not exists (select from map_places where name = 'Cafe 2' or address = '2 Main St') and not exists (select from map_places_in_view(-73.3, 44.4, -73.1, 44.5) where id = 'osm-n2');
  assert admin_places('hidden') #>> '{0,name}' = 'Cafe 2', admin_places('hidden');
end $$;
select pg_temp.be('d');
select pg_temp.fails('select share_place(''osm-n2'', pg_temp.yes(''elevator_access''))', 'no_place');
select pg_temp.be('a');
reset role;
update map_places set name = 'Cafe 2 from a newer list' where id = 'osm-n2';
do $$ begin assert (select name from map_places where id = 'osm-n2') = 'Hidden'; end $$;
set role authenticated;
select admin_undo(pg_temp.entry('hid_place'));
do $$ begin assert (select name || address || notes from get_place('osm-n2')) = 'Cafe 2 from a newer list2 Main StRamp at the side', (select name || notes from get_place('osm-n2')); end $$;
select admin_hide_place('pc-0000000c', 'Test');
do $$ begin assert not exists (select from places where id = 'pc-0000000c') and not exists (select from search_places('newer cafe', 0, -73.2, 44.47)); end $$;
select admin_undo(pg_temp.entry('hid_place'));
do $$ begin assert shared_places('pc-0000000c') #>> '{0,name}' = 'Newer Cafe'; end $$;

-- Two entries for one place.
select pg_temp.be('d');
select share_place('osm-n5', pg_temp.yes('elevator_access') || pg_temp.yes('step_free_entrance'));
select share_place('osm-n6', pg_temp.yes('elevator_access', 'no'));
select pg_temp.be('a');
do $$ begin
  perform admin_merge_place('osm-n5', 'osm-n6', 'Same door');
  assert pg_temp.shown('osm-n6', 'step_free_entrance') = 'yes' and pg_temp.shown('osm-n6', 'elevator_access') = 'no';
  assert merged_into('osm-n5') = 'osm-n6' and (select gone_on from get_place('osm-n5')) = current_date;
  perform pg_temp.fails('select admin_merge_place(''osm-n6'', ''osm-n5'')', 'not_valid');
  perform admin_undo(pg_temp.entry('merged_place'));
  assert pg_temp.shown('osm-n6', 'step_free_entrance') is null and pg_temp.shown('osm-n5', 'step_free_entrance') = 'yes' and merged_into('osm-n5') is null;
end $$;

-- Verified: staff said so, or two people agree. A newer answer takes the mark away and goes to review.
select pg_temp.be('c');
select share_place('osm-n5', pg_temp.yes('elevator_access'));
do $$ begin assert pg_temp.shown('osm-n5', 'elevator_access') = 'yes!', 'two people agree'; end $$;
select share_place('osm-n6', pg_temp.yes('elevator_access', 'yes', current_date - 1));
select pg_temp.be('a');
do $$ begin
  assert pg_temp.shown('osm-n6', 'elevator_access') = 'no' and jsonb_array_length(admin_review('conflicts')) = 1, admin_review('conflicts');
  perform admin_verify('osm-n6', 'elevator_access', 'yes');
  assert pg_temp.shown('osm-n6', 'elevator_access') = 'yes!' and admin_review('conflicts') = '[]', admin_review('conflicts');
  assert shared_places('osm-n6') #> '{0,checks,verified}' ? 'elevator_access';
  perform admin_undo(pg_temp.entry('verified'));
  assert pg_temp.shown('osm-n6', 'elevator_access') = 'no';
  perform admin_verify('osm-n6', 'elevator_access', 'yes');
  perform pg_temp.fails('select admin_verify(''osm-n6'', ''venue_capacity'', ''yes'')', 'not_valid');
  perform pg_temp.fails('select admin_verify(''osm-n6'', ''elevator_access'', ''unsure'')', 'check');
end $$;
select pg_temp.be('d');
select share_place('osm-n6', pg_temp.yes('elevator_access', 'sometimes', current_date + 1));
select pg_temp.be('a');
do $$ begin assert pg_temp.shown('osm-n6', 'elevator_access') = 'sometimes' and jsonb_array_length(admin_review('conflicts')) = 1; end $$;

-- A leader works only in their area, sees no members, and can't change places.
select pg_temp.be('b');
select ask_to_lead('Burlington', 'I live here', -73.2, 44.47);
select pg_temp.fails('select ask_to_lead(''Burlington'', ''Again'', -73.2, 44.47)', 'already_done');
select pg_temp.be('a');
do $$ begin
  assert admin_team() #>> '{requests,0,area}' = 'Burlington', admin_team();
  perform pg_temp.fails('select admin_set_role(pg_temp.id(''b''), ''leader'', ''Burlington'', -73.2, 44.47, 5)', 'not_valid');
  perform admin_set_role(pg_temp.id('b'), 'leader', 'Burlington', -73.2, 44.47, 5, current_date + 365);
  assert admin_team() -> 'requests' = '[]';
  perform pg_temp.fails('select admin_set_role(pg_temp.id(''a''), null)', 'last_admin');
end $$;
select pg_temp.fails('select delete_my_account()', 'last_admin');
select pg_temp.be('e');
select report_place('osm-n7', 'closed');
select report_place('osm-n7', 'private', 'It is my home');
select report_place('osm-n900', 'closed');
select share_place('osm-n900', pg_temp.yes('elevator_access') || pg_temp.note('Far away'));
select pg_temp.be('b', 'aal1');
do $$ declare r jsonb := admin_reports(); begin
  assert jsonb_array_length(r) = 1 and r #>> '{0,reason}' = 'closed' and r #> '{0,by}' = 'null', r;
  assert admin_waiting() = '{"notes": [], "places": []}', admin_waiting();
  assert admin_home() ->> 'reports' = '1' and admin_home() ->> 'urgent' = '0';
  perform pg_temp.fails('select admin_place(''osm-n900'')', 'outside_area');
  perform pg_temp.fails('select admin_verify(''osm-n900'', ''elevator_access'', ''yes'')', 'outside_area');
  assert admin_place('osm-n5') ->> 'log' is null and admin_place('osm-n5') #>> '{given,0,by}' is null, admin_place('osm-n5');
  perform pg_temp.fails('select admin_hide_place(''osm-n5'', ''x'')', 'staff_only');
  perform pg_temp.fails('select admin_members()', 'staff_only');
  perform pg_temp.fails('select admin_photos()', 'staff_only');
  perform pg_temp.fails('select admin_set_role(pg_temp.id(''b''), ''admin'')', 'staff_only');
  perform pg_temp.fails('select admin_undo(1)', 'staff_only');
  perform share_place('osm-n8', pg_temp.yes('elevator_access'));
  perform pg_temp.fails('select admin_verify(''osm-n8'', ''elevator_access'', ''yes'')', 'own_answer');
  perform admin_verify('osm-n5', 'step_free_entrance', 'yes');
  assert admin_correct_place('osm-n7', '{"name": "Cafe Seven"}', 'New sign') = 'suggested';
  assert (select name from get_place('osm-n7')) = 'Cafe 7';
  perform admin_close_report((r #>> '{0,id}')::bigint, 'fixed');
end $$;
select pg_temp.be('a');
do $$ declare r jsonb := admin_reports(); begin
  assert jsonb_array_length(r) = 3 and r #>> '{0,reason}' = 'private' and exists (select from jsonb_array_elements(r) x where x #>> '{proposal,name}' = 'Cafe Seven'), r;
  assert admin_reports(true) #>> '{0,outcome}' = 'fixed';
  perform admin_undo(pg_temp.entry('closed_report'));
  assert jsonb_array_length(admin_reports()) = 4;
  perform admin_set_role(pg_temp.id('b'), null);
end $$;
select pg_temp.be('b');
select pg_temp.fails('select admin_home()', 'staff_only');

-- Photos show once the file is there, and storage follows the same rules.
select pg_temp.be('d');
do $$ declare it uuid := add_photo('osm-n9', 'The ramp'); begin
  perform set_config('test.photo', it::text, false);
  insert into storage.objects values ('photos', it || '.jpg');
  perform pg_temp.fails('insert into storage.objects values (''photos'', gen_random_uuid() || ''.jpg'')', 'row-level security');
  assert (select count(*) from storage.objects) = 1, 'the sender sees it';
  assert shared_places('osm-n9') = '[]', 'nothing to show yet';
  perform pg_temp.fails(format('select photo_arrived(%L)', gen_random_uuid()), 'not_valid');
end $$;
select pg_temp.be('c');
do $$ begin
  assert (select count(*) from storage.objects) = 0 and (select count(id) from photos) = 0;
  perform pg_temp.fails(format('select photo_arrived(%L)', current_setting('test.photo')), 'not_');
  perform pg_temp.fails(format('select report_photo(%L, ''private'')', current_setting('test.photo')), 'no_place');
end $$;
select pg_temp.be('a', 'aal1');
do $$ begin assert (select count(*) from storage.objects) = 0, 'not without the second step'; end $$;
select pg_temp.be('a');
do $$ begin
  assert (select count(*) from storage.objects) = 1 and jsonb_array_length(admin_photos()) = 0;
end $$;
select pg_temp.be('d');
do $$ begin assert photo_arrived(current_setting('test.photo')::uuid) #>> '{photos,0,alt}' = 'The ramp', 'everyone sees it at once'; end $$;
select pg_temp.be('a');
do $$ begin
  assert jsonb_array_length(admin_photos()) = 1;
  perform admin_describe_photo(current_setting('test.photo')::uuid, 'A wooden ramp');
  perform pg_temp.fails(format('select admin_describe_photo(%L, '' '')', current_setting('test.photo')), 'not_valid');
end $$;
set role anon;
do $$ begin assert (select count(*) from storage.objects) = 1 and shared_places('osm-n9') #>> '{0,photos,0,alt}' = 'A wooden ramp', shared_places('osm-n9'); end $$;
do $$ begin perform pg_temp.fails(format('select report_photo(%L, ''private'')', current_setting('test.photo')), 'permission denied'); end $$;
set role authenticated;
-- Anyone signed in can report it, and only admins get the report.
select pg_temp.be('c');
do $$ declare photo uuid := current_setting('test.photo')::uuid; begin
  perform report_photo(photo, 'private', 'A face');
  perform report_photo(photo, 'private');
  perform report_place('osm-n9', 'private', 'A home');
  perform pg_temp.fails(format('select report_photo(%L, ''closed'')', photo), 'not_valid');
  perform pg_temp.fails(format('select report_photo(%L, ''other'')', photo), 'not_valid');
  perform pg_temp.fails(format('select admin_hide_photo(%L, ''x'')', photo), 'staff_only');
  perform pg_temp.fails(format('select admin_describe_photo(%L, ''x'')', photo), 'staff_only');
end $$;
select pg_temp.be('a');
do $$ begin
  assert (select count(*) from jsonb_array_elements(admin_reports()) r where r #>> '{photo,id}' = current_setting('test.photo') and r ->> 'details' = 'A face') = 1, admin_reports();
  assert (select count(*) from jsonb_array_elements(admin_reports()) r where r ->> 'details' = 'A home' and r -> 'photo' = 'null') = 1, admin_reports();
  assert exists (select from jsonb_array_elements(admin_place('osm-n9') -> 'reports') r where r #>> '{photo,alt}' = 'A wooden ramp');
  perform admin_hide_photo(current_setting('test.photo')::uuid, 'A face');
  assert not exists (select from jsonb_array_elements(admin_reports()) r where r #>> '{photo,id}' = current_setting('test.photo')), 'hiding closes its reports';
  assert shared_places('osm-n9') = '[]' and jsonb_array_length(admin_photos('hidden')) = 1;
  perform admin_undo(pg_temp.entry('hid_photo'));
  assert jsonb_array_length(shared_places('osm-n9') #> '{0,photos}') = 1;
end $$;

-- Points: nothing counts until it is confirmed or two weeks old, and hidden things don't.
select pg_temp.be('d');
do $$ declare p jsonb := my_points(); begin assert p ->> 'points' = '10' and p ->> 'waiting' = '18', p; end $$;
select pg_temp.be('e');
do $$ declare p jsonb := my_points(); begin assert p ->> 'points' = '0' and p ->> 'waiting' = '10', p; end $$;
reset role;
update points set at = now() - interval '15 days' where member_id = pg_temp.id('e');
set role authenticated;
do $$ begin assert my_points() ->> 'points' = '10'; end $$;

-- Exchange: only known places, only access answers, and never over what a person said.
select pg_temp.be('a');
do $$ declare m jsonb; r jsonb; begin
  m := admin_exchange_match('[{"ref": "q1", "name": "Café 20", "lon": -73.198, "lat": 44.47}, {"ref": "q2", "name": "Nowhere Bar", "lon": -73.198, "lat": 44.47}, {"ref": "q3", "name": "No spot"}]');
  assert m #>> '{0,place,id}' = 'osm-n20' and m #> '{1,place}' = 'null' and m #> '{2,place}' = 'null', m;
  r := admin_exchange_import(jsonb_build_array(
    jsonb_build_object('ref', 'q1', 'place', 'osm-n20', 'answers', pg_temp.yes('elevator_access') || pg_temp.yes('onsite_housing') || pg_temp.yes('made_up')),
    jsonb_build_object('ref', 'q5', 'place', 'osm-n5', 'answers', pg_temp.yes('step_free_entrance', 'no', current_date + 1))));
  assert r = '{"places": 2, "answers": 2}', r;
  assert pg_temp.shown('osm-n20', 'elevator_access') = 'yes' and shared_places('osm-n20') #> '{0,checks,imported}' = '["elevator_access"]';
  assert pg_temp.shown('osm-n5', 'step_free_entrance') = 'yes!' and jsonb_array_length(admin_review('conflicts')) = 2, admin_review('conflicts');
  r := admin_exchange_export();
  assert jsonb_array_length(r) = 1 and r #>> '{0,ref}' = 'q5' and r #>> '{0,answers,step_free_entrance,answer}' = 'yes', r;
  perform admin_undo(pg_temp.entry('imported'));
  assert shared_places('osm-n20') = '[]' and (select name from get_place('osm-n20')) = 'Cafe 20' and jsonb_array_length(admin_review('conflicts')) = 1;
end $$;

-- Blocking lasts, also when the account is deleted and made again.
do $$ begin
  perform pg_temp.fails('select admin_block(pg_temp.id(''a''), true, ''x'')', 'is_staff');
  perform admin_block(pg_temp.id('d'), true, 'Spam');
  assert pg_temp.shown('osm-n5', 'step_free_entrance') = 'yes!', 'blocking alone leaves the answers';
  assert admin_undo_work(pg_temp.id('d'), null, 'Spam') > 0;
  assert pg_temp.shown('osm-n6', 'elevator_access') = 'yes!' and shared_places('osm-n9') = '[]';
  perform admin_undo(pg_temp.entry('undid_work'));
  assert pg_temp.shown('osm-n6', 'elevator_access') = 'sometimes' and shared_places('osm-n9') <> '[]';
end $$;
select pg_temp.be('d');
select pg_temp.fails('select share_place(''osm-n1'', ''{}'')', 'blocked');
select delete_my_account();
reset role;
insert into auth.users (id, email) values (pg_temp.id('9'), 'D+again@Example.com');
set role authenticated;
select pg_temp.be('9');
select join_place_compass('2026-12-30');
select pg_temp.fails('select share_place(''osm-n1'', ''{}'')', 'blocked');
-- What the deleted account shared can still be undone together.
select pg_temp.be('a');
do $$ declare t uuid; begin
  select (g #>> '{by,trail}')::uuid into t from jsonb_array_elements(admin_place('osm-n6') -> 'given') g where g #>> '{by,trail}' is not null;
  assert jsonb_array_length(admin_trail(t) -> 'shared') > 0;
  perform admin_undo_work(null, t, 'Spam');
  assert pg_temp.shown('osm-n6', 'elevator_access') = 'yes!';
  perform admin_block(pg_temp.id('9'), false, 'Wrote in');
end $$;
select pg_temp.be('9');
select share_place('osm-n1', '{}');
reset role;
update private.trails set left_at = now() - interval '91 days';
set role authenticated;
select pg_temp.be('a');
select admin_home();
reset role;
do $$ begin assert not exists (select from contributions where trail is not null) and not exists (select from private.trails); end $$;
set role authenticated;

-- Erasing, and looking up an address, are logged without the address.
select pg_temp.be('a');
do $$ begin
  assert admin_find_email(' C@example.com ') ->> 'id' = pg_temp.id('c')::text;
  perform pg_temp.fails('select admin_see_email(pg_temp.id(''c''), '''')', 'reason');
  assert admin_see_email(pg_temp.id('c'), 'They wrote in') = 'c@example.com';
  assert (admin_member(pg_temp.id('c')) ->> 'answers')::integer > 0;
  perform admin_erase_member(pg_temp.id('c'), 'Asked us to');
  perform pg_temp.fails('select admin_member(pg_temp.id(''c''))', 'no_member');
  assert shared_places('osm-n1') = '[]' and shared_places('pc-0000000c') = '[]';
  assert jsonb_array_length(admin_activity()) > 20 and admin_activity()::text not like '%@%';
end $$;
reset role;
do $$ begin assert not exists (select from auth.users where email like 'c@%') and not exists (select from answer_history where place_id = 'osm-n1'); end $$;
