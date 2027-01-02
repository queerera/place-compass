-- Shared photos show right away, and anyone who is signed in can report one.

-- No longer "approved": the photo's file reached storage.
alter table public.photos rename column approved to arrived;
update public.photos p set arrived = true where not p.arrived and p.hidden_by is null
  and exists (select from storage.objects o where o.bucket_id = 'photos' and o.name = p.id::text || '.jpg');
do $$ declare spot text; begin
  for spot in select distinct p.place_id from public.photos p where p.arrived loop perform private.tidy_place(spot); end loop;
end $$;

-- A report about one photo. It goes when the photo does.
alter table public.reports add column photo_id uuid references public.photos (id) on delete cascade;
create index reports_photo on public.reports (photo_id) where photo_id is not null;

create or replace function public.may_add_photo(file text) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select from public.photos p join public.members m on m.id = p.member_id where p.id::text || '.jpg' = file and p.member_id = auth.uid() and not p.arrived and p.hidden_by is null and not m.blocked) $$;

-- The last step of sharing a photo: its file is there, so everyone can see it.
create function public.photo_arrived(photo uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me uuid := private.member(); spot text;
begin
  if not exists (select from storage.objects o where o.bucket_id = 'photos' and o.name = photo::text || '.jpg') then raise exception 'not_valid'; end if;
  update public.photos p set arrived = true where p.id = photo and p.member_id = me and p.hidden_by is null returning p.place_id into spot;
  if spot is null then raise exception 'not_yours'; end if;
  perform private.earn(me, 'photo', spot);
  perform private.tidy_place(spot);
  return public.shared_places(spot) -> 0;
end
$$;

create or replace function public.add_photo(place text, alt text, credit text default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me uuid := private.member(); given jsonb := jsonb_build_object('alt', alt, 'credit', credit); made uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(place, 1));
  if private.short(given, 'alt', 300) is null then raise exception 'not_valid'; end if;
  if (select count(*) from public.photos p where p.member_id = me and p.created_at > now() - interval '1 day') >= 30
    or (select count(*) from public.photos p where p.member_id = me and p.place_id = place and p.hidden_by is null) >= 3 then raise exception 'too_many'; end if;
  insert into public.places (id, map_place_id, shown) select m.id, m.id, false from public.map_places m where m.id = place and m.source <> 'hidden' on conflict do nothing;
  if not exists (select from public.places p where p.id = place and p.hidden_by is null and (not p.held or exists (select from public.place_creators c where c.place_id = place and c.member_id = me)))
    then raise exception 'no_place'; end if;
  insert into public.photos (place_id, member_id, alt, credit) values (place, me, private.short(given, 'alt', 300), coalesce(private.short(given, 'credit', 80), '')) returning id into made;
  return made;
end
$$;

-- Points for a photo count after 14 days, when nobody hid it.
create or replace function private.points_of(member uuid) returns jsonb
language sql stable set search_path = ''
as $$
  with mine as (
    select c.place_id, bool_or(a.verified_on is not null and a.answer is not distinct from c.answer and a.capacity is not distinct from c.capacity) as confirmed
    from public.contributions c left join public.place_answers a on a.place_id = c.place_id and a.question = c.question
    where c.member_id = member and c.question <> 'notes' and c.hidden_by is null group by c.place_id
  ), each as (
    select p.at::date as day, private.worth(p.kind) as worth, p.kind = 'report' or m.confirmed or p.at < now() - interval '14 days' as settled
    from public.points p left join mine m on m.place_id = p.place_id left join public.places s on s.id = p.place_id
    where p.member_id = member and (p.kind in ('photo', 'report') or (m.place_id is not null and not s.held and s.hidden_by is null))
  ), days as (
    select least(100, coalesce(sum(worth) filter (where settled), 0)) as settled, least(100, sum(worth)) as both_kinds from each group by day
  )
  select jsonb_build_object('points', coalesce(sum(settled), 0), 'waiting', coalesce(sum(both_kinds - settled), 0),
    'confirmed', (select count(*) from public.contributions c join public.place_answers a on a.place_id = c.place_id and a.question = c.question
      where c.member_id = member and c.hidden_by is null and a.verified_on is not null and a.answer is not distinct from c.answer and a.capacity is not distinct from c.capacity))
  from days
$$;

create or replace function private.photos_with_work() returns trigger language plpgsql security definer set search_path = ''
as $$
declare spot text;
begin
  for spot in
    with changed as (update public.photos p set hidden_by = null where p.hidden_by = new.id returning p.place_id, p.member_id, p.arrived),
      paid as (insert into public.points (member_id, kind, place_id) select distinct c.member_id, 'photo', c.place_id from changed c where c.arrived and c.member_id is not null on conflict do nothing)
    select place_id from changed loop
    perform private.tidy_place(spot);
  end loop;
  return null;
end
$$;

create or replace function public.report_place(place text, reason text, details text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := private.member();
  told text := private.short(jsonb_build_object('details', report_place.details), 'details', 1000);
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  if not exists (select from public.map_places m where m.id = place) and not exists (select from public.places p where p.id = place) then raise exception 'no_place'; end if;
  if report_place.reason = 'other' and told is null then raise exception 'not_valid'; end if;
  if (select count(*) from public.reports r where r.member_id = me and r.created_at > now() - interval '1 day') >= 50 then raise exception 'too_many'; end if;
  -- Sending the same report again only updates it.
  update public.reports r set details = coalesce(told, r.details)
    where r.member_id = me and r.place_id = place and r.reason = report_place.reason and r.photo_id is null and r.handled_at is null;
  if not found then
    insert into public.reports (member_id, place_id, reason, details) values (me, place, report_place.reason, told);
  end if;
end
$$;

create function public.report_photo(photo uuid, reason text, details text default null) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare
  me uuid := private.member();
  told text := private.short(jsonb_build_object('details', details), 'details', 1000);
  spot text := (select p.place_id from public.photos p where p.id = photo and p.shown);
begin
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  if spot is null then raise exception 'no_place'; end if;
  if reason is null or reason not in ('private', 'harmful', 'wrong_details', 'other') or (reason = 'other' and told is null) then raise exception 'not_valid'; end if;
  if (select count(*) from public.reports r where r.member_id = me and r.created_at > now() - interval '1 day') >= 50 then raise exception 'too_many'; end if;
  update public.reports r set details = coalesce(told, r.details) where r.member_id = me and r.photo_id = photo and r.reason = report_photo.reason and r.handled_at is null;
  if not found then insert into public.reports (member_id, place_id, photo_id, reason, details) values (me, spot, photo, report_photo.reason, told); end if;
end
$$;

-- Only admins can hide photos, so local leaders don't get the reports about them.
create or replace function public.admin_reports(done boolean default false, page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true);
begin
  return (select coalesce(jsonb_agg(x.line order by x.n), '[]') from (
    select row_number() over () as n, y.line from (
      select jsonb_build_object('id', r.id, 'place', private.place_line(r.place_id), 'reason', r.reason, 'details', r.details, 'at', r.created_at,
        'proposal', r.proposal, 'photo', (select jsonb_build_object('id', p.id, 'alt', p.alt, 'credit', p.credit, 'hidden', p.hidden_by is not null) from public.photos p where p.id = r.photo_id), 'handled_at', r.handled_at, 'outcome', r.outcome, 'note', r.note,
        'by', private.person(me, r.member_id), 'handled_by', private.person(me, r.handled_by)) as line
      from public.reports r
      where (r.handled_at is not null) = done
        and (me.role = 'admin' or (r.reason not in ('harmful', 'private') and r.proposal is null and r.photo_id is null and private.in_area(me, r.place_id)))
      order by case when done then null else r.reason not in ('harmful', 'private') end, case when done then r.handled_at end desc, r.created_at
      limit 50 offset greatest(page, 0) * 50) y) x);
end
$$;

create or replace function public.admin_close_report(report bigint, outcome text, note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true); r public.reports;
begin
  select * into r from public.reports x where x.id = report for update;
  if r.id is null or r.handled_at is not null then raise exception 'already_done'; end if;
  if not private.in_area(me, r.place_id) or (me.role <> 'admin' and (r.reason in ('harmful', 'private') or r.proposal is not null or r.photo_id is not null)) then raise exception 'outside_area'; end if;
  if outcome not in ('fixed', 'no_problem', 'cannot_tell', 'spam') then raise exception 'not_valid'; end if;
  if length(note) > 500 then raise exception 'too_long'; end if;
  update public.reports x set handled_at = now(), handled_by = me.member_id, outcome = admin_close_report.outcome, note = nullif(trim(admin_close_report.note), '') where x.id = report;
  perform private.log('closed_report', r.place_id, null, coalesce(nullif(trim(note), ''), outcome), jsonb_build_object('report', report));
end
$$;

create or replace function public.admin_place(place text) returns jsonb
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
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details, 'at', r.created_at, 'proposal', r.proposal, 'photo', (select jsonb_build_object('id', p.id, 'alt', p.alt, 'credit', p.credit, 'hidden', p.hidden_by is not null) from public.photos p where p.id = r.photo_id)) order by r.created_at), '[]')
      from public.reports r where r.place_id = place and r.handled_at is null and (me.role = 'admin' or (r.reason not in ('harmful', 'private') and r.photo_id is null))),
    'log', case when me.role = 'admin' then private.log_lines(place => place) end);
end
$$;

create or replace function public.admin_home() returns jsonb
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true); all_of_it boolean := me.role = 'admin';
begin
  perform private.forget_old();
  return jsonb_build_object('role', me.role, 'area', me.area, 'ends_on', me.ends_on,
    'urgent', case when all_of_it then (select count(*) from public.reports r where r.handled_at is null and r.reason in ('harmful', 'private')) else 0 end,
    'reports', (select count(*) from public.reports r where r.handled_at is null and (all_of_it or (r.reason not in ('harmful', 'private') and r.proposal is null and r.photo_id is null and private.in_area(me, r.place_id)))),
    'notes', jsonb_array_length(public.admin_waiting() -> 'notes'),
    'places', jsonb_array_length(public.admin_waiting() -> 'places'),
    'requests', case when all_of_it then (select count(*) from public.leader_requests r where r.decided_at is null) else 0 end,
    'conflicts', jsonb_array_length(public.admin_review('conflicts')),
    'old', jsonb_array_length(public.admin_review('old')));
end
$$;

create or replace function public.admin_photos(kind text default 'shown', page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff();
begin
  return (select coalesce(jsonb_agg(x.line), '[]') from (
    select jsonb_build_object('id', p.id, 'place', private.place_line(p.place_id), 'alt', p.alt, 'credit', p.credit, 'at', p.created_at, 'by', private.person(me, p.member_id), 'hidden', p.hidden_by is not null) as line
    from public.photos p
    where case kind when 'hidden' then p.hidden_by is not null else p.shown end
      -- Registered but never sent, because the connection dropped.
      and exists (select from storage.objects o where o.bucket_id = 'photos' and o.name = p.id::text || '.jpg')
    order by p.created_at desc limit 30 offset greatest(page, 0) * 30) x);
end
$$;

drop function public.admin_decide_photo(uuid, boolean, text, text);

-- Hiding a photo also answers the reports about it.
create function public.admin_hide_photo(photo uuid, reason text) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(); p public.photos; entry bigint;
begin
  select * into p from public.photos x where x.id = photo for update;
  if p.id is null or p.hidden_by is not null then raise exception 'already_done'; end if;
  if coalesce(trim(reason), '') = '' then raise exception 'reason'; end if;
  entry := private.log('hid_photo', p.place_id, p.member_id, reason, '{}');
  update public.photos x set hidden_by = entry where x.id = photo;
  if p.member_id is not null and not exists (select from public.photos x where x.member_id = p.member_id and x.place_id = p.place_id and x.shown) then
    delete from public.points o where o.member_id = p.member_id and o.kind = 'photo' and o.place_id = p.place_id;
  end if;
  update public.reports r set handled_at = now(), handled_by = me.member_id, outcome = 'fixed' where r.photo_id = photo and r.handled_at is null;
  perform private.tidy_place(p.place_id);
end
$$;

-- People who can't see a photo rely on its description.
create function public.admin_describe_photo(photo uuid, alt text) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare p public.photos; words text := private.short(jsonb_build_object('alt', alt), 'alt', 300);
begin
  perform private.staff();
  if words is null then raise exception 'not_valid'; end if;
  select * into p from public.photos x where x.id = photo for update;
  if p.id is null then raise exception 'already_done'; end if;
  update public.photos x set alt = words where x.id = photo;
  perform private.log('described_photo', p.place_id, p.member_id, null);
end
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.photo_arrived(uuid), public.report_photo(uuid, text, text), public.admin_hide_photo(uuid, text), public.admin_describe_photo(uuid, text) from public, anon, authenticated;
grant execute on function public.photo_arrived(uuid), public.report_photo(uuid, text, text), public.admin_hide_photo(uuid, text), public.admin_describe_photo(uuid, text) to authenticated;
