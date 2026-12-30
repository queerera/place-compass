import type { StyleSpecification } from "maplibre-gl";

const width = (small: number, large: number) =>
  ["interpolate", ["exponential", 1.6], ["zoom"], 12, small, 18, large] as unknown as number;
const kind = (...kinds: string[]) => ["in", ["get", "kind"], ["literal", kinds]] as never;
const lines = { "line-cap": "round", "line-join": "round" } as const;
const FONT = ["Atkinson Hyperlegible Next"];
const halo = { "text-halo-color": "#FFFFFF", "text-halo-width": 1.8 };

/** Drawn from our own file, so no map company learns where people are looking. */
export const MAP_STYLE: StyleSpecification = {
  version: 8,
  sources: { city: { type: "geojson", data: "/map/burlington.geojson" } },
  layers: [
    { id: "land", type: "background", paint: { "background-color": "#F1F3EE" } },
    { id: "green", type: "fill", source: "city", filter: kind("green"), paint: { "fill-color": "#CFE3C4" } },
    { id: "water", type: "fill", source: "city", filter: kind("water"), paint: { "fill-color": "#BCDCEB" } },
    { id: "path", type: "line", source: "city", minzoom: 14, filter: kind("path"), layout: lines, paint: { "line-color": "#7E9A78", "line-width": width(1, 4), "line-dasharray": [2, 2] } },
    { id: "rail", type: "line", source: "city", filter: kind("rail"), paint: { "line-color": "#8A929C", "line-width": width(1, 4), "line-dasharray": [4, 2] } },
    { id: "street-edge", type: "line", source: "city", filter: kind("street", "walk"), layout: lines, paint: { "line-color": "#C3CBC4", "line-width": width(1.4, 20) } },
    { id: "main-edge", type: "line", source: "city", filter: kind("main", "major"), layout: lines, paint: { "line-color": "#A9B3AB", "line-width": width(3.4, 27) } },
    { id: "street", type: "line", source: "city", filter: kind("street"), layout: lines, paint: { "line-color": "#FFFFFF", "line-width": width(0.8, 17) } },
    { id: "walk", type: "line", source: "city", filter: kind("walk"), layout: lines, paint: { "line-color": "#F6E3C5", "line-width": width(0.8, 17) } },
    { id: "main", type: "line", source: "city", filter: kind("main", "major"), layout: lines, paint: { "line-color": "#FFFFFF", "line-width": width(2.4, 24) } },
    { id: "main-name", type: "symbol", source: "city", minzoom: 13, filter: kind("main", "major"), layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONT, "text-size": 14 }, paint: { "text-color": "#3F4854", ...halo } },
    { id: "street-name", type: "symbol", source: "city", minzoom: 15, filter: kind("street", "walk"), layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONT, "text-size": 14 }, paint: { "text-color": "#3F4854", ...halo } },
    { id: "green-name", type: "symbol", source: "city", minzoom: 13.5, filter: kind("green-name"), layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 14, "text-max-width": 8 }, paint: { "text-color": "#2B5122", ...halo } },
    { id: "water-name", type: "symbol", source: "city", filter: kind("water-name"), layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 16, "text-max-width": 6 }, paint: { "text-color": "#1D4F6B", "text-halo-color": "#E4F2F9", "text-halo-width": 1.5 } },
  ],
};
