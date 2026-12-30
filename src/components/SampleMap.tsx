import type { Place } from "@/lib/places";
import { Pin } from "./Pin";

const WIDTH = 390;
const HEIGHT = 330;
const TOP = 54; // The drawing starts this far down.

/** A drawn stand-in. The real map replaces this component. */
export function SampleMap({ places, selectedId, onSelect, describe }: {
  places: Place[];
  selectedId?: string;
  onSelect: (id: string) => void;
  describe: (place: Place) => string;
}) {
  return (
    <div className="map">
      <svg viewBox={`0 ${TOP} ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        <rect width="390" height="520" fill="#EEF1EC" />
        <path d="M262 60H390V236H262Z" fill="#CFE3C4" />
        <g fill="#E1E6DE"><path d="M14 40H84V108H14ZM112 34H200V104H112ZM112 150H150V244H112ZM232 262H290V340H232ZM14 300H84V400H14ZM112 330H200V430H112Z" /></g>
        {([["#C3CBC4", 16], ["#FFFFFF", 13]] as const).map(([color, width]) => (
          <path key={color} d="M0 126H390M0 262L390 252M98 0V456M218 0V474M0 418L390 372" fill="none" stroke={color} strokeWidth={width} />
        ))}
        <g fontSize="11" fontWeight="700" fill="#3F4854"><text x="122" y="130">Main Street</text><text x="292" y="226" fill="#2B5122">Town green</text></g>
      </svg>
      <ul className="plain">
        {places.map((p) => (
          <li key={p.id} style={{ left: `${(p.x / WIDTH) * 100}%`, top: `${((p.y + 54 - TOP) / HEIGHT) * 100}%` }}>
            <button type="button" className="map-pin" aria-pressed={p.id === selectedId} aria-label={`${p.name}, ${p.type}. ${describe(p)}`} onClick={() => onSelect(p.id)}>
              <Pin place={p} size={56} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
