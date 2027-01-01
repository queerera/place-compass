// The map library loads its worker from a URL, so its files are served from public/.
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public/maplibre", { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  copyFileSync(`node_modules/maplibre-gl/dist/${file}`, `public/maplibre/${file}`);
}

// The lock screen is drawn without the app, so its letters come from public/ too.
for (const weight of [400, 700, 800]) {
  copyFileSync(`node_modules/@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-${weight}-normal.woff2`, `public/lock/letters-${weight}.woff2`);
}
