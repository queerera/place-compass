-- The 33 starter places become ordinary public-map places, under their Overture
-- ids. Any that people have added something to would stay.
delete from public.places p
where p.replaces_map_id is not null and p.notes is null
  and exists (select from public.map_places m where m.id = p.replaces_map_id)
  and not exists (select from public.place_answers a where a.place_id = p.id);
