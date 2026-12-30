# Place Compass

Know before you go. Place Compass is a community map of how accessible places are, starting in New England. It is a Queer Era project.

This is an early test version. The places are made up, there are no accounts, and answers stay on your device.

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
- `src/lib/places.ts`: sample places, and how a pin picture is chosen.
- `src/lib/store.ts`: saved places, needs and answers, kept on the device.
- `src/components/SampleMap.tsx`: a drawing that the real map will replace.
- `public/pins`: map pins. Shape shows the step-free answer; the small badge shows restrooms.

This repository is public. Never commit passwords, keys or personal data.
