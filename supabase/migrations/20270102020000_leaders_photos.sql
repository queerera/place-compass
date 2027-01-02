-- Local leaders, points, and photos that wait for review.

/* ---------- Points ---------- */

-- One row for each helpful thing. Whether it counts yet is worked out when it is read.
create table public.points (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.members (id) on delete cascade,
  kind text not null check (kind in ('add', 'fill', 'recheck', 'confirm', 'photo', 'report')),
  place_id text not null,
  year integer not null default extract(year from now()),
  at timestamptz not null default now(),
  unique (member_id, kind, place_id, year)
);
create index points_place on public.points (place_id);
alter table public.points enable row level security;
revoke all on public.points from anon, authenticated;

create function private.worth(kind text) returns integer language sql immutable set search_path = ''
as $$ select case kind when 'add' then 10 when 'fill' then 10 when 'recheck' then 8 when 'confirm' then 5 else 3 end $$;

create function private.earn(me uuid, kind text, place text) returns void language sql set search_path = ''
as $$ insert into public.points (member_id, kind, place_id) values (me, kind, place) on conflict do nothing $$;

-- Called by share_place before it saves. "Unsure" earns the same as "Yes", so nobody is paid to guess.
create or replace function private.before_answers(me uuid, place text, answers jsonb) returns void
language plpgsql set search_path = ''
as $$
declare last_check date;
begin
  if not exists (select from jsonb_each(answers) a where a.key <> 'notes' and a.value <> 'null') then return; end if;
  if exists (select from public.place_creators c where c.place_id = place and c.member_id = me and c.created_at = now()) then
    perform private.earn(me, 'add', place);
    return;
  end if;
  select max(a.checked_on) into last_check from public.place_answers a where a.place_id = place;
  if last_check is null then perform private.earn(me, 'fill', place);
  elsif last_check < current_date - 365 then perform private.earn(me, 'recheck', place);
  elsif exists (select from public.contributions c where c.place_id = place and c.member_id is distinct from me and c.hidden_by is null) then perform private.earn(me, 'confirm', place);
  end if;
end
$$;

-- What people shared before there were points.
insert into public.points (member_id, kind, place_id, at, year)
select c.member_id, case when k.place_id is not null then 'add' else 'fill' end, c.place_id, min(c.created_at), extract(year from min(c.created_at))
from public.contributions c left join public.place_creators k on k.place_id = c.place_id and k.member_id = c.member_id
where c.member_id is not null and c.question <> 'notes' group by 1, 2, 3;

-- Answers count once someone else or staff confirmed one of them, or after 14 days.
-- Hidden ones never count, and no more than 100 points count for one day.
create function private.points_of(member uuid) returns jsonb
language sql stable set search_path = ''
as $$
  with mine as (
    select c.place_id, bool_or(a.verified_on is not null and a.answer is not distinct from c.answer and a.capacity is not distinct from c.capacity) as confirmed
    from public.contributions c left join public.place_answers a on a.place_id = c.place_id and a.question = c.question
    where c.member_id = member and c.question <> 'notes' and c.hidden_by is null group by c.place_id
  ), each as (
    select p.at::date as day, private.worth(p.kind) as worth, p.kind in ('photo', 'report') or m.confirmed or p.at < now() - interval '14 days' as settled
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

-- A report that led to a fix earns points too.
create function private.report_points() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.outcome = 'fixed' and old.outcome is null and new.member_id is not null then perform private.earn(new.member_id, 'report', new.place_id);
  elsif new.outcome is null and old.outcome = 'fixed' then delete from public.points p where p.member_id = new.member_id and p.kind = 'report' and p.place_id = new.place_id;
  end if;
  return null;
end
$$;
create trigger report_points after update of outcome on public.reports for each row execute function private.report_points();

/* ---------- Local leaders ---------- */

create table public.leader_requests (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.members (id) on delete cascade,
  area text not null,
  about text not null,
  lon float8 not null,
  lat float8 not null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  accepted boolean
);
create unique index leader_requests_open on public.leader_requests (member_id) where decided_at is null;
alter table public.leader_requests enable row level security;
revoke all on public.leader_requests from anon, authenticated;

create function public.ask_to_lead(area text, about text, lon float8, lat float8) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me uuid := private.member(); given jsonb := jsonb_build_object('area', area, 'about', about);
begin
  if private.short(given, 'area', 80) is null or private.short(given, 'about', 1000) is null then raise exception 'not_valid'; end if;
  if lon is null or lat is null or not (lon between -73.8 and -66.85 and lat between 40.9 and 47.55) then raise exception 'outside'; end if;
  if exists (select from public.leader_requests r where r.member_id = me and (r.decided_at is null or r.decided_at > now() - interval '30 days')) then raise exception 'already_done'; end if;
  insert into public.leader_requests (member_id, area, about, lon, lat) values (me, private.short(given, 'area', 80), private.short(given, 'about', 1000), ask_to_lead.lon, ask_to_lead.lat);
  perform private.alert('review');
end
$$;

-- Points, and how far along someone is. 200 points and 20 confirmed answers bring an invitation.
create function public.my_points() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select private.points_of(auth.uid()) || jsonb_build_object('asked', (select jsonb_build_object('at', r.created_at, 'decided', r.decided_at is not null, 'accepted', r.accepted)
      from public.leader_requests r where r.member_id = auth.uid() order by r.id desc limit 1),
    'leads', (select jsonb_build_object('area', s.area, 'ends_on', s.ends_on) from public.staff s where s.member_id = auth.uid() and s.role = 'leader' and s.ends_on >= current_date))
  where auth.uid() is not null
$$;

create function public.admin_team() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
begin
  perform private.staff();
  return jsonb_build_object(
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', s.member_id, 'name', private.who(s.member_id), 'role', s.role, 'area', s.area, 'lon', s.lon, 'lat', s.lat, 'km', s.km, 'since', s.since, 'ends_on', s.ends_on) order by s.role, s.area), '[]') from public.staff s),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'member', r.member_id, 'name', private.who(r.member_id), 'area', r.area, 'about', r.about, 'lon', r.lon, 'lat', r.lat, 'at', r.created_at) || private.points_of(r.member_id) order by r.created_at), '[]')
      from public.leader_requests r where r.decided_at is null),
    'ready', (select coalesce(jsonb_agg(private.member_line(x.member_id) || x.points), '[]') from (
      select p.member_id, private.points_of(p.member_id) as points from public.points p join public.members m on m.id = p.member_id
      where not m.blocked and not exists (select from public.staff s where s.member_id = p.member_id) group by p.member_id having sum(private.worth(p.kind)) >= 200) x
      where (x.points ->> 'points')::integer >= 200 and (x.points ->> 'confirmed')::integer >= 20));
end
$$;

create function public.admin_set_role(member uuid, role text, area text default null, lon float8 default null, lat float8 default null, km float8 default null, ends_on date default null) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(); was public.staff;
begin
  if not exists (select from public.members m where m.id = member and not m.blocked) then raise exception 'no_member'; end if;
  select * into was from public.staff s where s.member_id = member for update;
  perform pg_advisory_xact_lock(7);
  if was.role = 'admin' and role is distinct from 'admin' and not exists (select from public.staff s where s.role = 'admin' and s.member_id <> member) then raise exception 'last_admin'; end if;
  delete from public.staff s where s.member_id = member;
  if role is not null then
    if role = 'leader' and (coalesce(trim(area), '') = '' or ends_on is null or ends_on <= current_date or ends_on > current_date + 400) then raise exception 'not_valid'; end if;
    insert into public.staff (member_id, role, area, lon, lat, km, ends_on)
    values (member, admin_set_role.role, case when role = 'leader' then left(trim(admin_set_role.area), 80) end, case when role = 'leader' then admin_set_role.lon end,
      case when role = 'leader' then admin_set_role.lat end, case when role = 'leader' then admin_set_role.km end, case when role = 'leader' then admin_set_role.ends_on end);
    update public.members m set trusted = true where m.id = member;
  end if;
  update public.leader_requests r set decided_at = now(), accepted = role is not null where r.member_id = member and r.decided_at is null;
  perform private.log(case when role is null then 'ended_role' when role = 'admin' then 'made_admin' else 'made_leader' end, null, member, case when role = 'leader' then trim(area) || ', until ' || ends_on end);
end
$$;

create function public.admin_decline_leader(request bigint) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare who uuid;
begin
  perform private.staff();
  update public.leader_requests r set decided_at = now(), accepted = false where r.id = request and r.decided_at is null returning r.member_id into who;
  if who is null then raise exception 'already_done'; end if;
  perform private.log('declined_leader', null, who, null);
end
$$;

/* ---------- Photos ---------- */

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  place_id text not null references public.places (id) on delete cascade,
  member_id uuid references public.members (id) on delete set null,
  alt text not null,
  credit text not null default '',
  created_at timestamptz not null default now(),
  approved boolean not null default false,
  hidden_by bigint references public.admin_log (id),
  shown boolean generated always as (approved and hidden_by is null) stored
);
create index photos_place on public.photos (place_id);
create index photos_member on public.photos (member_id);
alter table public.photos enable row level security;
revoke all on public.photos from anon, authenticated;
grant select (id, place_id, alt, credit, shown) on public.photos to anon, authenticated;
create policy "Anyone can see approved photos" on public.photos for select to anon, authenticated
  using (shown and exists (select from public.places p where p.id = place_id));

-- The bucket is private. Storage asks these functions for every picture.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('photos', 'photos', false, 3145728, '{image/jpeg}') on conflict (id) do nothing;

create function public.may_add_photo(file text) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select from public.photos p join public.members m on m.id = p.member_id where p.id::text || '.jpg' = file and p.member_id = auth.uid() and not p.approved and p.hidden_by is null and not m.blocked) $$;

create function public.may_see_photo(file text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select from public.photos p join public.places s on s.id = p.place_id where p.id::text || '.jpg' = file and (
    (p.shown and s.shown) or (p.member_id = auth.uid() and p.hidden_by is null)))
    -- Also files whose record is gone, because storage only removes what it can show.
    or exists (select from public.staff a join public.members m on m.id = a.member_id where a.member_id = auth.uid() and a.role = 'admin' and not m.blocked and (select auth.jwt()) ->> 'aal' = 'aal2')
$$;

-- A file can be removed by the person who added it, and by an admin once it is hidden or its record is gone.
create function public.may_remove_photo(file text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select from public.photos p where p.id::text || '.jpg' = file and p.member_id = auth.uid())
    or (exists (select from public.staff a join public.members m on m.id = a.member_id where a.member_id = auth.uid() and a.role = 'admin' and not m.blocked and (select auth.jwt()) ->> 'aal' = 'aal2')
      and not exists (select from public.photos p where p.id::text || '.jpg' = file and p.hidden_by is null))
$$;
revoke execute on function public.may_add_photo(text), public.may_see_photo(text), public.may_remove_photo(text) from public;
grant execute on function public.may_see_photo(text) to anon, authenticated;
grant execute on function public.may_add_photo(text), public.may_remove_photo(text) to authenticated;
create policy "Members add photos they registered" on storage.objects for insert to authenticated with check (bucket_id = 'photos' and public.may_add_photo(name));
create policy "Approved photos can be seen" on storage.objects for select to anon, authenticated using (bucket_id = 'photos' and public.may_see_photo(name));
create policy "People remove their own photos" on storage.objects for delete to authenticated using (bucket_id = 'photos' and public.may_remove_photo(name));

-- Every photo waits for review, whoever sends it.
create function public.add_photo(place text, alt text, credit text default null) returns uuid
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
  perform private.alert('review');
  return made;
end
$$;

create function public.remove_my_photo(photo uuid) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare spot text;
begin
  delete from public.photos p where p.id = photo and p.member_id = private.member() returning p.place_id into spot;
  if spot is null then raise exception 'not_yours'; end if;
  perform private.tidy_place(spot);
end
$$;

create function public.admin_photos(kind text default 'waiting', page integer default 0) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff();
begin
  return (select coalesce(jsonb_agg(x.line), '[]') from (
    select jsonb_build_object('id', p.id, 'place', private.place_line(p.place_id), 'alt', p.alt, 'credit', p.credit, 'at', p.created_at, 'by', private.person(me, p.member_id), 'hidden', p.hidden_by is not null) as line
    from public.photos p
    where case kind when 'waiting' then not p.approved and p.hidden_by is null when 'hidden' then p.hidden_by is not null else p.shown end
      -- Registered but never sent, because the connection dropped.
      and exists (select from storage.objects o where o.bucket_id = 'photos' and o.name = p.id::text || '.jpg')
    order by p.created_at limit 30 offset greatest(page, 0) * 30) x);
end
$$;

create function public.admin_decide_photo(photo uuid, approve boolean, reason text default null, alt text default null) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare p public.photos; entry bigint;
begin
  perform private.staff();
  select * into p from public.photos x where x.id = photo for update;
  if p.id is null or p.hidden_by is not null or (approve and p.approved) then raise exception 'already_done'; end if;
  if approve then
    update public.photos x set approved = true, alt = coalesce(private.short(jsonb_build_object('alt', admin_decide_photo.alt), 'alt', 300), x.alt) where x.id = photo;
    perform private.log('approved_photo', p.place_id, p.member_id, null);
    if p.member_id is not null then perform private.earn(p.member_id, 'photo', p.place_id); end if;
  else
    if coalesce(trim(reason), '') = '' then raise exception 'reason'; end if;
    entry := private.log('hid_photo', p.place_id, p.member_id, reason, '{}');
    update public.photos x set hidden_by = entry where x.id = photo;
    if p.member_id is not null and not exists (select from public.photos x where x.member_id = p.member_id and x.place_id = p.place_id and x.shown) then
      delete from public.points o where o.member_id = p.member_id and o.kind = 'photo' and o.place_id = p.place_id;
    end if;
  end if;
  perform private.tidy_place(p.place_id);
end
$$;

-- After the file itself is gone. Can't be undone, so the log entry can't be either.
create function public.admin_delete_photo(photo uuid) returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare p public.photos;
begin
  perform private.staff();
  delete from public.photos x where x.id = photo and x.hidden_by is not null returning * into p;
  if p.id is null then raise exception 'already_done'; end if;
  update public.admin_log l set before = null where l.id = p.hidden_by and l.action = 'hid_photo';
  perform private.log('deleted_photo', p.place_id, p.member_id, null);
  perform private.tidy_place(p.place_id);
end
$$;

/* ---------- Photos in what was there ---------- */

create or replace function private.tidy_place(place text) returns void
language plpgsql set search_path = ''
as $$
begin
  delete from public.places p where p.id = place and p.map_place_id is not null and p.notes is null and p.hidden_by is null
    and not exists (select from public.place_answers a where a.place_id = p.id)
    and not exists (select from public.contributions c where c.place_id = p.id)
    and not exists (select from public.photos f where f.place_id = p.id);
  update public.places p set shown = not p.held and p.hidden_by is null
    and (p.map_place_id is null or p.notes is not null or exists (select from public.place_answers a where a.place_id = p.id) or exists (select from public.photos f where f.place_id = p.id and f.shown))
    where p.id = place;
end
$$;

create or replace function public.shared_places(only_place text default null) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'type', c.type, 'icon', c.icon, 'address', c.address, 'town', c.town, 'state', c.state,
    'lon', extensions.st_x(c.location), 'lat', extensions.st_y(c.location), 'gone_on', c.gone_on, 'waiting', p.held,
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'alt', f.alt, 'credit', f.credit) order by f.id), '[]') from public.photos f where f.place_id = c.id and f.shown),
    'notes', c.notes, 'details', p.details, 'checks', public.place_checks(c.id))), '[]')
  from public.community_places c join public.places p on p.id = c.id
  where case when only_place is null then p.shown and c.gone_on is null else c.id = only_place end
$$;

create or replace function private.hide_photos(member uuid, entry bigint) returns void language plpgsql set search_path = ''
as $$
declare spot text;
begin
  for spot in with gone as (update public.photos p set hidden_by = entry where p.member_id = member and p.hidden_by is null returning p.place_id) select place_id from gone loop
    perform private.tidy_place(spot);
  end loop;
end
$$;

create or replace function private.erase_photos(member uuid) returns jsonb language plpgsql set search_path = ''
as $$
declare files jsonb; spot text;
begin
  select coalesce(jsonb_agg(p.id), '[]') into files from public.photos p where p.member_id = member;
  for spot in with gone as (delete from public.photos p where p.member_id = member returning p.place_id) select distinct place_id from gone loop
    perform private.tidy_place(spot);
  end loop;
  return files;
end
$$;

-- Take back a place this member added. Once other people have added to it, it stays.
create or replace function public.remove_my_place(place text) returns void
language plpgsql security definer set search_path = ''
as $$
declare me uuid := private.member();
begin
  perform pg_advisory_xact_lock(hashtextextended(place, 1));
  if not exists (select from public.place_creators c where c.place_id = place and c.member_id = me) then raise exception 'not_yours'; end if;
  if exists (select from public.contributions c where c.place_id = place and c.member_id is distinct from me)
    or exists (select from public.photos f where f.place_id = place and f.member_id is distinct from me) then raise exception 'others_added'; end if;
  delete from public.places p where p.id = place;
end
$$;

-- Undoing brings hidden photos back.
create function private.photos_with_work() returns trigger language plpgsql security definer set search_path = ''
as $$
declare spot text;
begin
  for spot in
    with changed as (update public.photos p set hidden_by = null where p.hidden_by = new.id returning p.place_id, p.member_id, p.approved),
      paid as (insert into public.points (member_id, kind, place_id) select distinct c.member_id, 'photo', c.place_id from changed c where c.approved and c.member_id is not null on conflict do nothing)
    select place_id from changed loop
    perform private.tidy_place(spot);
  end loop;
  return null;
end
$$;
create trigger photos_with_work after update of undone_by on public.admin_log for each row when (new.undone_by is not null) execute function private.photos_with_work();

/* ---------- Home ---------- */

-- What needs attention. Opening it also clears old versions.
create function public.admin_home() returns jsonb
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare me public.staff := private.staff(true); all_of_it boolean := me.role = 'admin';
begin
  perform private.forget_old();
  return jsonb_build_object('role', me.role, 'area', me.area, 'ends_on', me.ends_on,
    'urgent', case when all_of_it then (select count(*) from public.reports r where r.handled_at is null and r.reason in ('harmful', 'private')) else 0 end,
    'reports', (select count(*) from public.reports r where r.handled_at is null and (all_of_it or (r.reason not in ('harmful', 'private') and r.proposal is null and private.in_area(me, r.place_id)))),
    'notes', jsonb_array_length(public.admin_waiting() -> 'notes'),
    'places', jsonb_array_length(public.admin_waiting() -> 'places'),
    'photos', case when all_of_it then jsonb_array_length(public.admin_photos()) else 0 end,
    'requests', case when all_of_it then (select count(*) from public.leader_requests r where r.decided_at is null) else 0 end,
    'conflicts', jsonb_array_length(public.admin_review('conflicts')),
    'old', jsonb_array_length(public.admin_review('old')));
end
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare f text;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'admin\_%' or p.proname in ('add_photo', 'remove_my_photo', 'ask_to_lead', 'my_points')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
