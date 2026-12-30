import { labelName, labelOf, type PhotoLabel } from "@/lib/labels";
import { Icon } from "./Icon";

/**
 * A picture with its labels on top. `ratio` is width divided by height, so the
 * box always has the picture's own shape and the labels sit in the right spots.
 */
export function LabeledPicture({ ratio, labels, active, onPick, onKeyDown, onClick, frameRef, children }: {
  ratio: number;
  labels: readonly PhotoLabel[];
  active?: string;
  /** Makes each label a button. */
  onPick?: (label: PhotoLabel) => void;
  onKeyDown?: (e: React.KeyboardEvent, label: PhotoLabel) => void;
  onClick?: (e: React.MouseEvent) => void;
  frameRef?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}) {
  return (
    <div ref={frameRef} className="labeled" style={{ "--ratio": ratio } as React.CSSProperties} onClick={onClick}>
      {children}
      <ul className="plain" aria-label="Labels on this picture">
        {labels.filter(({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1).map((label) => {
          const text = <><Icon name={labelOf(label.kind).icon} size={18} />{labelName(label)}</>;
          return (
            <li key={label.kind} className={`photo-label${label.y < 0.2 ? " below" : ""}${active === label.kind ? " active" : ""}`} style={{ left: `${label.x * 100}%`, top: `${label.y * 100}%` }}>
              {/* Slides sideways near the edges, so the words always stay on the picture. */}
              {onPick ? (
                <button type="button" className="label-text" style={{ transform: `translateX(${-label.x * 100}%)` }} aria-pressed={active === label.kind}
                  onClick={(e) => { e.stopPropagation(); onPick(label); }} onKeyDown={(e) => onKeyDown?.(e, label)}>{text}</button>
              ) : <span className="label-text" style={{ transform: `translateX(${-label.x * 100}%)` }}>{text}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
