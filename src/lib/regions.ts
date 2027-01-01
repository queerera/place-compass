/**
 * Which skyline the Community page shows for a spot, and which places light its
 * windows. Coordinates are town centers; distances are rough on purpose.
 */
type At = { lon: number; lat: number };
export interface Region {
  /** Missing where there is only a kind of place, not a named town. */
  name?: string;
  /** An id in skylines.json. Missing where the plain night town is shown. */
  skyline?: string;
}
type Circle = [name: string, skyline: string, lat: number, lon: number, km: number];

const [VILLAGE, HARBOR, MILL, MOUNTAIN] = ["shared-village-green", "shared-harbor-town", "shared-mill-city", "shared-mountain-town"];

/** Towns with a name on the page. Where two overlap, the closer one wins. */
const TOWNS: Circle[] = [
  ["Boston", "boston", 42.358, -71.06, 12],
  ["Worcester", "worcester", 42.263, -71.802, 10],
  ["Providence", "providence", 41.824, -71.413, 10],
  ["Hartford", "hartford", 41.766, -72.673, 12],
  ["New Haven", "new-haven", 41.308, -72.928, 10],
  ["Portland", "portland-me", 43.659, -70.257, 12],
  ["Burlington", "burlington-vt", 44.476, -73.212, 12],
  ["Manchester", "manchester-nh", 42.996, -71.455, 10],
  ["Concord", "concord-nh", 43.208, -71.538, 10],
  ["Portsmouth", "portsmouth-nh", 43.072, -70.763, 10],
  ["Lakes Region", "lakes-region-nh", 43.6, -71.38, 28],
  ["North Conway", "north-conway-nh", 44.054, -71.128, 20],
  ["Springfield", "springfield-ma", 42.102, -72.59, 10],
  ["Cambridge", "cambridge-ma", 42.374, -71.11, 5],
  ["Provincetown", "provincetown-ma", 42.058, -70.179, 10],
  ["Northampton", "northampton-ma", 42.325, -72.641, 9],
  ["Bridgeport", "bridgeport-ct", 41.179, -73.189, 10],
  ["Stamford", "stamford-ct", 41.053, -73.539, 10],
  ["Newport", "newport-ri", 41.49, -71.313, 10],
  ["Montpelier", "montpelier-vt", 44.26, -72.575, 12],
  ["Bennington", "bennington-vt", 42.878, -73.197, 15],
  ["Augusta", "augusta-me", 44.311, -69.78, 12],
  ["Ogunquit", "ogunquit-me", 43.249, -70.599, 8],
  ["Brattleboro", VILLAGE, 42.851, -72.558, 10],
  ["Middlebury", VILLAGE, 44.015, -73.167, 10],
  ["Keene", VILLAGE, 42.934, -72.278, 10],
  ["Lenox", VILLAGE, 42.357, -73.285, 8],
  ["Bar Harbor", HARBOR, 44.388, -68.204, 12],
  ["Camden", HARBOR, 44.21, -69.065, 8],
  ["Mystic", HARBOR, 41.354, -71.967, 8],
  ["Plymouth", HARBOR, 41.958, -70.667, 12],
  ["Lowell", MILL, 42.633, -71.316, 9],
  ["Lawrence", MILL, 42.707, -71.163, 7],
  ["Fall River", MILL, 41.702, -71.155, 9],
  ["New Bedford", MILL, 41.636, -70.934, 9],
  ["Lewiston", MILL, 44.1, -70.215, 10],
  ["Nashua", MILL, 42.765, -71.468, 9],
  ["Pawtucket", MILL, 41.879, -71.383, 5],
  ["Waterbury", MILL, 41.558, -73.052, 9],
  ["Holyoke", MILL, 42.204, -72.616, 7],
  ["Stowe", MOUNTAIN, 44.465, -72.687, 12],
  ["Bethel", MOUNTAIN, 44.404, -70.79, 15],
  ["Killington", MOUNTAIN, 43.678, -72.78, 12],
];

/** Stretches of coast and hills around and between those towns. The names are only notes. */
const STRETCHES: Circle[] = [
  ["Greenwich", HARBOR, 41.03, -73.62, 8],
  ["Norwalk", HARBOR, 41.11, -73.4, 10],
  ["Milford", HARBOR, 41.22, -73.05, 9],
  ["Guilford", HARBOR, 41.28, -72.65, 13],
  ["Old Saybrook", HARBOR, 41.29, -72.37, 14],
  ["New London", HARBOR, 41.355, -72.1, 12],
  ["Westerly", HARBOR, 41.33, -71.8, 15],
  ["Narragansett", HARBOR, 41.43, -71.46, 15],
  ["Block Island", HARBOR, 41.17, -71.58, 10],
  ["Bristol", HARBOR, 41.67, -71.27, 8],
  ["Martha’s Vineyard", HARBOR, 41.39, -70.6, 25],
  ["Nantucket", HARBOR, 41.28, -70.08, 20],
  ["Cape Cod", HARBOR, 41.7, -70.3, 36],
  ["Scituate", HARBOR, 42.2, -70.73, 13],
  ["Salem", HARBOR, 42.52, -70.88, 9],
  ["Gloucester", HARBOR, 42.61, -70.66, 13],
  ["Newburyport", HARBOR, 42.81, -70.87, 9],
  ["Hampton", HARBOR, 42.93, -70.82, 7],
  ["York", HARBOR, 43.15, -70.63, 10],
  ["Kennebunkport", HARBOR, 43.36, -70.47, 10],
  ["Old Orchard Beach", HARBOR, 43.51, -70.39, 10],
  ["Freeport", HARBOR, 43.86, -70.03, 14],
  ["Boothbay Harbor", HARBOR, 43.85, -69.63, 16],
  ["Rockland", HARBOR, 44.1, -69.11, 18],
  ["Belfast", HARBOR, 44.43, -69, 16],
  ["Stonington", HARBOR, 44.2, -68.65, 22],
  ["Mount Desert Island", HARBOR, 44.35, -68.3, 22],
  ["Schoodic", HARBOR, 44.42, -68, 18],
  ["Machias", HARBOR, 44.65, -67.5, 30],
  ["Eastport", HARBOR, 44.9, -67, 22],
  ["The Berkshires", VILLAGE, 42.4, -73.2, 35],
  ["Western Massachusetts hill towns", VILLAGE, 42.55, -72.75, 22],
];

const km = (a: At, b: At) => Math.hypot((a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * 111.2);
function closest(circles: Circle[], spot: At) {
  return circles
    .map(([name, skyline, lat, lon, reach]) => ({ name, skyline, reach, away: km(spot, { lat, lon }) }))
    .filter(({ reach, away }) => away <= reach)
    .sort((a, b) => a.away - b.away)[0];
}

/** Vermont and New Hampshire, roughly. Their other towns share the village green. */
const inVermontOrNewHampshire = ({ lon, lat }: At) =>
  lat > 42.73 && lat < 45.31 && lon > -73.44 && lon < (lat > 43.3 ? -71.02 : -70.9) && !(lat < 42.89 && lon > -71.25);

export function regionOf(spot: At): Region {
  const town = closest(TOWNS, spot);
  if (town) return { name: town.name, skyline: town.skyline };
  return { skyline: closest(STRETCHES, spot)?.skyline ?? (inVermontOrNewHampshire(spot) ? VILLAGE : undefined) };
}

/** The places that light the windows: those in the same town, or around the spot if it is in none. */
export function inRegion<P extends At>(places: P[], spot: At): P[] {
  const { name } = regionOf(spot);
  return places.filter((p) => regionOf(p).name === name && (name !== undefined || km(spot, p) <= 15));
}
