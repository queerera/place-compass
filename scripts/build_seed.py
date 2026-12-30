"""Write the migration that adds the rubric questions and the hand-picked places."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
q = lambda value: "'" + str(value).replace("'", "''") + "'"
rubric = json.loads((ROOT / "src/data/rubric.json").read_text())
places = json.loads((ROOT / "src/data/burlington.json").read_text())

questions = [(i["key"], s["key"], i["label"], i["help"]) for s in rubric for i in s["items"]]
rows = ",\n".join(f"  ({', '.join(map(q, item))}, {n})" for n, item in enumerate(questions, 1))
spots = ",\n".join(
    f"  ({q(p['id'])}, {q('ov-' + p['overtureId'])}, {q(p['name'])}, {q(p['type'])}, {q(p['icon'])}, {q(p['address'])}, "
    f"'Burlington', 'VT', extensions.st_setsrid(extensions.st_makepoint({p['lon']}, {p['lat']}), 4326))"
    for p in places
)
out = ROOT / "supabase/migrations/20261230150100_seed.sql"
out.write_text(f"""-- Written by scripts/build_seed.py.
insert into public.rubric_questions (key, section, label, help, sort) values
{rows};

-- Overture Maps Foundation, CDLA Permissive 2.0. No answers: nobody has checked these places yet.
insert into public.places (id, replaces_map_id, name, type, icon, address, town, state, location) values
{spots};
""")
print(len(questions), "questions,", len(places), "places")
