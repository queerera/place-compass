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
  pin: "M12 21.5C8 17 5 13.5 5 10A7 7 0 0 1 19 10C19 13.5 16 17 12 21.5ZM12 7.5A2.5 2.5 0 1 0 12 12.5A2.5 2.5 0 1 0 12 7.5Z",
  share: "M12 15V3.5M7.5 8L12 3.5L16.5 8M5 12V20.5H19V12",
  clock: "M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3ZM12 7.5V12L15 14",
  phone: "M5 3.5H9L11 8.5L8.5 10.5C9.5 12.5 11.5 14.5 13.5 15.5L15.5 13L20.5 15V19A1.5 1.5 0 0 1 19 20.5C11 20.5 3.5 13 3.5 5A1.5 1.5 0 0 1 5 3.5Z",
  link: "M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3ZM3 12H21M12 3C9 6 9 18 12 21M12 3C15 6 15 18 12 21",
  route: "M12 2.5L21.5 12L12 21.5L2.5 12ZM9 15V11.5H15M12.7 9L15.2 11.5L12.7 14",
  info: "M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3ZM12 11V16.5M12 7.6V7.7",
  camera: "M3 7.5H7.5L9 5H15L16.5 7.5H21V19H3ZM12 9.5A3.5 3.5 0 1 0 12 16.5A3.5 3.5 0 1 0 12 9.5Z",
  gear: "M10.2 2.8H13.8L14.4 5.5L16.4 6.6L19 5.8L20.8 8.9L18.8 10.8V13.2L20.8 15.1L19 18.2L16.4 17.4L14.4 18.5L13.8 21.2H10.2L9.6 18.5L7.6 17.4L5 18.2L3.2 15.1L5.2 13.2V10.8L3.2 8.9L5 5.8L7.6 6.6L9.6 5.5ZM12 9A3 3 0 1 0 12 15A3 3 0 1 0 12 9Z",
  locate: "M12 6A6 6 0 1 0 12 18A6 6 0 1 0 12 6ZM12 2V6M12 18V22M2 12H6M18 12H22",
  down: "M5 9.5L12 16.5L19 9.5",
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
        fillRule="evenodd"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
