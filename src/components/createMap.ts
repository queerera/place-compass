import type { Map as LibreMap } from "maplibre-gl";
import { MAP_STYLE } from "./mapStyle";

/** The area the map file covers. */
export const LIMITS: [[number, number], [number, number]] = [[-73.37, 44.435], [-73.165, 44.548]];

export async function createMap(container: HTMLElement, options: { center: [number, number]; zoom: number; title: string }): Promise<LibreMap> {
  const lib = await import("maplibre-gl");
  // Load the label font first, or the first labels are drawn in another one.
  await document.fonts.load('16px "Atkinson Hyperlegible Next"').catch(() => {});
  if (!container.isConnected) throw new Error("The page moved on");
  lib.setWorkerUrl(`${location.origin}/maplibre/maplibre-gl-worker.mjs`);
  const map = new lib.Map({
    container, style: MAP_STYLE, maxBounds: LIMITS, maxZoom: 19, center: options.center, zoom: options.zoom,
    dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false,
    locale: { "Map.Title": options.title },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  return map;
}
