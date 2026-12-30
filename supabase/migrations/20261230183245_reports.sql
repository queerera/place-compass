-- "Report closed or wrong". Reports are read only by Queer Era, in Supabase.

create table public.reports (
  id bigint generated always as identity primary key,
  member_id uuid references public.members (id) on delete set null,
  -- Any place on the map, also one nobody has added to, so there is no foreign key.
  place_id text not null,
  reason text not null check (reason in ('closed', 'moved', 'wrong_details', 'duplicate', 'private', 'harmful', 'other')),
  details text,
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  outcome text
);
create index reports_open on public.reports (created_at) where handled_at is null;
create index reports_member on public.reports (member_id, created_at);

alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;

create function public.report_place(place text, reason text, details text default null) returns void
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
    where r.member_id = me and r.place_id = place and r.reason = report_place.reason and r.handled_at is null;
  if not found then
    insert into public.reports (member_id, place_id, reason, details) values (me, place, report_place.reason, told);
  end if;
end
$$;
revoke execute on function public.report_place(text, text, text) from public, anon, authenticated;
grant execute on function public.report_place(text, text, text) to authenticated;
