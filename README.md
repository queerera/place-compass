# Place Compass

Know before you go. Place Compass is a community map of how accessible places are, starting in New England. It is a Queer Era project.

This is an early test version. It covers 33 popular places in Burlington, Vermont. They are real, but nobody has checked them yet, so every answer starts empty. There are no accounts, and answers stay on your device.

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
```

The tests run the main tasks on a phone and a computer screen, and check every page against the WCAG 2.2 AA rules that can be tested automatically. That does not replace testing with disabled people.

## How it is built

- `src/lib/questions.ts`: the questions. Keys match the Queer Era rubric.
- `src/data/burlington.json`: the places. `src/lib/places.ts` reads them, searches them and chooses pin pictures.
- `src/lib/store.ts`: saved places, needs and answers, kept on the device.
- `src/components/PlaceMap.tsx`: the map, drawn with MapLibre from `public/map/burlington.geojson`. It uses no outside map service, so nobody else learns where people look.
- `scripts/build_burlington.py`: rebuilds both files from Overture Maps.
- `public/pins`: map pins. Shape shows the step-free answer; the small badge shows restrooms.

## Where the data comes from

Both files come from the Overture Maps release of 2026-12-16 and have their own licenses:

- Places (`src/data/burlington.json`): [Overture Maps Foundation](https://overturemaps.org), CDLA Permissive 2.0, from records by Meta, Microsoft and BrightQuery. Names, types and three locations were edited by hand, and closed places were left out.
- Map (`public/map/burlington.geojson`): © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and Overture Maps Foundation, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Keep this file separate from the places and answers.

This repository is public. Never commit passwords, keys or personal data.
