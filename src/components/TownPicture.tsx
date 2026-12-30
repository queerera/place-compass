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

const WINDOWS = BUILDINGS.flatMap(({ x, y, w }) => {
  const found: [number, number][] = [];
  for (let top = y + 8; top < 106; top += 17) found.push([x + w / 2 - 11, top], [x + w / 2 + 2, top]);
  return found;
});

/** The town at night. `share` (0 to 1) is how many windows are lit. */
export function TownPicture({ share }: { share: number }) {
  const lit = Math.round(WINDOWS.length * share);
  return (
    <svg viewBox="0 0 360 130" aria-hidden="true">
      {STARS.map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.6" fill="#FFFFFF" />)}
      <circle cx="338" cy="14" r="9" fill="#FFE9A8" />
      {BUILDINGS.map(({ x, y, w, color, roof }) => (
        <path key={x} fill={color} d={`M${x} ${y}${roof ? `L${x + w / 2} ${y - 17}L${x + w} ${y}` : `H${x + w}`}V130H${x}Z`} />
      ))}
      {/* 37 shares no factor with the window count, so lit windows scatter evenly. */}
      {WINDOWS.map(([x, y], i) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="9" height="10" rx="1.5" fill={(i * 37) % WINDOWS.length < lit ? "#FFD34E" : "#0B2B28"} />
      ))}
      <path d="M0 124H360V130H0Z" fill="#0B2B28" />
    </svg>
  );
}
