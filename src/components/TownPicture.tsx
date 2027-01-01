import SKYLINES from "@/data/skylines.json";

interface Shape { d: string; fill?: string; stroke?: string; width?: number; opacity?: number }
interface Skyline {
  id: string; alt: string; viewBox: string;
  back: Shape[]; lines: Shape[]; front: Shape[]; frontLines: Shape[];
  /** Left and top of each window, in the order they light up: from the ground floor up. */
  windows: number[][];
  windowSize: number[];
}

const BUILDINGS = [
  { x: 8, y: 58, w: 40, color: "#1B6B60", roof: true },
  { x: 52, y: 34, w: 34, color: "#5A1E8C", roof: false },
  { x: 90, y: 50, w: 46, color: "#C8321A", roof: true },
  { x: 140, y: 22, w: 38, color: "#14806A", roof: false },
  { x: 182, y: 60, w: 44, color: "#8A1250", roof: true },
  { x: 230, y: 38, w: 36, color: "#8E4FE0", roof: false },
  { x: 270, y: 54, w: 42, color: "#1B6B60", roof: true },
  { x: 316, y: 30, w: 36, color: "#C8321A", roof: false },
];
const STARS = [[24, 14], [74, 12], [118, 20], [206, 14], [256, 18], [300, 10], [214, 36]];

/** The plain night town, for places with no skyline of their own or to share. */
const PLAIN: Skyline = {
  id: "plain", alt: "A town at night.", viewBox: "0 0 360 130",
  back: [
    ...STARS.map(([x, y]) => ({ d: `M${x - 1.6} ${y}a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z`, fill: "#FFFFFF" })),
    { d: "M329 14a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z", fill: "#FFE9A8" },
    ...BUILDINGS.map(({ x, y, w, color, roof }) => ({ d: `M${x} ${y}${roof ? `L${x + w / 2} ${y - 17}L${x + w} ${y}` : `H${x + w}`}V130H${x}Z`, fill: color })),
  ],
  windows: BUILDINGS.flatMap(({ x, y, w }) => {
    const found: number[][] = [];
    for (let top = y + 8; top < 106; top += 17) found.push([x + w / 2 - 11, top], [x + w / 2 + 2, top]);
    return found;
  }).sort((a, b) => b[1] - a[1] || a[0] - b[0]),
  windowSize: [9, 10],
  lines: [], frontLines: [],
  front: [{ d: "M0 124H360V130H0Z", fill: "#0B2B28" }],
};

const draw = (shapes: Shape[], opacity?: number) => shapes.map((s, i) => (
  <path key={i} d={s.d} fill={s.fill ?? "none"} stroke={s.stroke} strokeWidth={s.width} strokeLinecap={s.stroke && !opacity ? "round" : undefined} opacity={s.opacity ?? opacity} />
));

/** A town at night. `share` (0 to 1) is how many windows are lit: one as soon as there is anything, all only at 1. */
export function TownPicture({ skyline, share }: { skyline?: string; share: number }) {
  const town = (SKYLINES as Skyline[]).find(({ id }) => id === skyline) ?? PLAIN;
  const lit = share > 0 ? Math.max(1, Math.floor(town.windows.length * share)) : 0;
  const [width, height] = town.windowSize;
  return (
    <svg viewBox={town.viewBox} role="img" aria-label={town.alt} data-skyline={town.id}>
      {draw(town.back)}
      {town.windows.map(([x, y], i) => (
        <rect key={i} x={x} y={y} width={width} height={height} rx="1" fill={i < lit ? "#FFD34E" : "#0B2B28"} />
      ))}
      {draw(town.lines, 0.75)}
      {draw(town.front)}
      {draw(town.frontLines)}
    </svg>
  );
}
