const PATHS = {
  search: "M10.5 4A6.5 6.5 0 1 0 10.5 17A6.5 6.5 0 1 0 10.5 4ZM15.5 15.5L20.5 20.5",
  plus: "M12 5V19M5 12H19",
  close: "M6 6L18 18M18 6L6 18",
  minus: "M5 12H19",
  all: "M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15",
  map: "M9 4L3 6.5V20L9 17.5L15 20L21 17.5V4L15 6.5ZM9 4V17.5M15 6.5V20",
  list: "M8 6H21M8 12H21M8 18H21M3.5 6H3.6M3.5 12H3.6M3.5 18H3.6",
  user: "M12 4A4 4 0 1 0 12 12A4 4 0 1 0 12 4ZM4 20.5C4.5 16.5 8 15 12 15S19.5 16.5 20 20.5",
  tune: "M4 7H13M17 7H20M4 17H7M11 17H20M15 4.8A2.2 2.2 0 1 0 15 9.2A2.2 2.2 0 1 0 15 4.8ZM9 14.8A2.2 2.2 0 1 0 9 19.2A2.2 2.2 0 1 0 9 14.8Z",
  check: "M5 12.5L10 17.5L19.5 7",
  back: "M14.5 5L7.5 12L14.5 19",
  next: "M9.5 5L16.5 12L9.5 19",
  save: "M6.5 3.5H17.5V20.5L12 16L6.5 20.5Z",
  together:
    "M4.5 4H19.5A2 2 0 0 1 21.5 6V15A2 2 0 0 1 19.5 17H12L7 21.5V17H4.5A2 2 0 0 1 2.5 15V6A2 2 0 0 1 4.5 4ZM8 10.5L11 13.3L16 7.8",
  compass: "M12 2.5A9.5 9.5 0 1 0 12 21.5A9.5 9.5 0 1 0 12 2.5ZM16.5 7.5L14 14L7.5 16.5L10 10Z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24, filled = false }: { name: IconName; size?: number; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="icon">
      <path
        d={PATHS[name]}
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
