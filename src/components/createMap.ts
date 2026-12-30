import type { Map as LibreMap } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { NEW_ENGLAND } from "@/lib/listed";
import { mapFile } from "./mapFile";
import { MAP_STYLE } from "./mapStyle";

const { west, south, east, north } = NEW_ENGLAND;

let ready = false;

export async function createMap(container: HTMLElement, options: { center: [number, number]; zoom: number; title: string }): Promise<LibreMap> {
  const lib = await import("maplibre-gl");
  // Load the label font first, or the first labels are drawn in another one.
  await document.fonts.load('16px "Atkinson Hyperlegible Next"').catch(() => {});
  if (!container.isConnected) throw new Error("The page moved on");
  if (!ready) {
    const protocol = new Protocol();
    protocol.add(mapFile);
    lib.addProtocol("pmtiles", protocol.tile);
    ready = true;
  }
  lib.setWorkerUrl(`${location.origin}/maplibre/maplibre-gl-worker.mjs`);
  const map = new lib.Map({
    container, style: MAP_STYLE, maxBounds: [[west, south], [east, north]], maxZoom: 19, center: options.center, zoom: options.zoom,
    dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false,
    locale: { "Map.Title": options.title },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  return map;
}
