# Place Compass

Know before you go. Place Compass is a community map of how accessible places are, starting in New England. It is a Queer Era project.

This is an early test version. It covers the places that public maps list in New England. They are real, but nobody has checked them yet, so every answer starts empty. Anyone can look places up. People who sign in with an emailed code share their answers and the places they add. Photos, profiles, needs and saved places stay on the device.

## Run it

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

## Check it

```bash
npm run typecheck
npm run build
PLAYWRIGHT_CHANNEL=chrome npm test
supabase/tests/run.sh   # the database rules, needs Docker
```

The tests run the main tasks on a phone and a computer screen, and check every page against the WCAG 2.2 AA rules that can be tested automatically. They use the files in `tests/fixtures` instead of the database, so they need no network. That does not replace testing with disabled people.

## The lock screen

While the app is being tested, one shared password opens it. It is kept only in the `APP_PASSWORD` environment variable in Vercel. After changing it there, redeploy; everyone then has to enter the new one. Without the variable, the app is open on your own computer and stays locked on Vercel. To take the lock off for good, delete `src/proxy.ts`, `src/lib/lockScreen.ts`, `tests/lock.spec.ts` and `public/lock`, and the lines about them in `playwright.config.ts` and `scripts/copy-map-worker.mjs`.

The lock covers everything this app serves. It does not cover this public repository or the database, which anyone can read with the key in `src/lib/listed.ts`.

## How it is built

- `src/proxy.ts`: checks the password before anything is served. `src/lib/lockScreen.ts` is the page it shows.
- `scripts/build-icons.mjs`: draws the browser tab icon, the home screen icons and the share image from the logo. They load without the password, and locked pages answer 200 instead of 401, so shared links show a preview.
- `src/data/rubric.json`: all 56 questions, copied from the Queer Era rubric. If a question changes there, change it here too.
- `src/lib/questions.ts`: the five main questions, used for filters and needs. Their keys are part of the rubric.
- `src/app/add/PlaceForm.tsx`: the form for new places and for updating a place. Each answer keeps the day it was last checked.
- `src/lib/photos.ts`: photos, kept in the browser's IndexedDB. Every photo is shrunk and loses its hidden location data.
- `src/lib/pages.tsx`: the policies and the About page. The policies are drafts that Queer Era must review before launch.
- `src/data/burlington.json`: 33 places whose names and types were edited by hand. They are ordinary public-map places now; the file corrects them when the list is rebuilt and moves anything kept under their old ids.
- `src/lib/places.ts`: searches places and chooses pin pictures.
- `src/lib/listed.ts`: the only file that reads from the Place Compass database. It loads the public-map places in view, searches all of New England, and gets single places. They are small dashed pins from zoom 16, are never counted in the numbered groups, and stand out once someone adds answers, notes or photos. A place someone saves or answers is copied to their device, so a new list can’t lose it. The database itself is in `supabase`.
- `src/lib/osmFacts.ts`: what OpenStreetMap says about access at a place, shown in its own box and on dashed pins. Filters include it, marked as not checked. It never changes group counts or badges.
- `src/lib/store.ts`: saved places, needs, answers, added places, display name and settings, kept on the device.
- `src/lib/account.ts`: signing in with an emailed code, through Supabase, and calling the database as that person.
- `src/lib/share.ts`: shares answers and added places. Everything is kept on the device first, so nothing is lost if sharing fails. Who gave an answer is never public.
- `src/components/ReportPlace.tsx`: “Report closed or wrong”. Reports wait in the `reports` table for Queer Era.
- `src/app/admin`: the admin area for Queer Era's team and local leaders. `src/lib/admin.ts` calls the database, which decides who may do what. How to set it up is in `supabase/README.md`.
- `src/lib/sharedPhotos.ts`: photos people choose to share. They show right away, anyone signed in can report one, and admins can hide it. The files are in a private storage bucket.
- `supabase`: the database. The newest answer to a question is the one shown. Admins block people and undo what they shared at `/admin`.
- `src/data/skylines.json`: the 27 night skylines on the Community page. Windows are listed from the ground floor up, and light in that order. `src/lib/regions.ts` decides which town shows which one, and which places light it.
- `src/components/PlaceMap.tsx`: the map, drawn with MapLibre. `mapFile.ts` reads the background map from our own storage, so no other map company learns where people look.
- `scripts/build_burlington.py`: rebuilds `burlington.json` from Overture Maps.
- `scripts/build_new_england_map.py`: rebuilds the background map of New England.
- `scripts/build_public_places.py`: rebuilds the public-map places from OpenStreetMap and Overture Maps. It leaves out closed places, repeats, home businesses and shelters.
- `scripts/build_openstreetmap_facts.py`: rebuilds `public/openstreetmap` from the OpenStreetMap planet file. Its `facts_of` decides which tags count as which question.
- `public/pins`: map pins. Shape shows the step-free answer; the small badge shows restrooms. A dashed outline means nobody here has checked. `scripts/build_unchecked_pins.py` makes the dashed ones.

## Where the data comes from

The files come from the Overture Maps release of 2026-12-16 and OpenStreetMap, and have their own licenses:

- Places (`src/data/burlington.json`): [Overture Maps Foundation](https://overturemaps.org), CDLA Permissive 2.0, from records by Meta, Microsoft and BrightQuery. Names, types and three locations were edited by hand, and closed places were left out.
- Map (in our storage, with a small part in `tests/fixtures/map.pmtiles`): © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and Overture Maps Foundation, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Keep this file separate from the places and answers.
- Public-map places (in our database, with the Burlington ones in `tests/fixtures/places.json`): © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (data of 2026-12-21) and Overture Maps Foundation, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Keep names, addresses and locations from this list out of the other files and out of Queer Era.
- OpenStreetMap access facts (`public/openstreetmap`): © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (data of 2026-12-21), under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Keep them apart from people’s answers and out of Queer Era.

This repository is public. Never commit passwords, keys or personal data.
