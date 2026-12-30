import { ANSWER_LABELS, type AnswerValue } from "@/lib/questions";

const CIRCLE = "M14 2A12 12 0 1 0 14 26A12 12 0 1 0 14 2Z";
const UNKNOWN = {
  shape: CIRCLE, fill: "#EEF0F3", stroke: "#5B6472", dash: "4 3",
  sign: "M10.8 11.2A3.2 3.2 0 1 1 15.6 14C14.4 14.7 14 15.2 14 16.4M14 19.9V20.1", ink: "#4A5261",
};
/** Same shapes as the map pins, so an answer reads the same everywhere. */
const MARKS: Record<AnswerValue, typeof UNKNOWN> = {
  yes: { shape: CIRCLE, fill: "#0B4F9E", stroke: "#0B4F9E", dash: "0", sign: "M8.5 14.5L12.5 18.5L20 10.5", ink: "#FFFFFF" },
  sometimes: { shape: "M14 1.5L26.5 14L14 26.5L1.5 14Z", fill: "#FFB31A", stroke: "#1B1F27", dash: "0", sign: "M8.5 15.2C10.5 11.5 12.5 12 14 14S17.5 16.5 19.5 12.8", ink: "#1B1F27" },
  no: { shape: "M3 5Q3 3 5 3H23Q25 3 25 5V23Q25 25 23 25H5Q3 25 3 23Z", fill: "#FFFFFF", stroke: "#1B1F27", dash: "0", sign: "M9.5 9.5L18.5 18.5M18.5 9.5L9.5 18.5", ink: "#1B1F27" },
  unsure: UNKNOWN,
  not_set: UNKNOWN,
};

export function AnswerMark({ value, size = 26 }: { value: AnswerValue; size?: number }) {
  const m = MARKS[value];
  return (
    <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true" className="icon">
      <path d={m.shape} fill={m.fill} stroke={m.stroke} strokeWidth="2" strokeDasharray={m.dash} strokeLinejoin="round" />
      <path d={m.sign} fill="none" stroke={m.ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AnswerRow({ label, value = "not_set", help }: { label: string; value?: AnswerValue; help?: string }) {
  return (
    <li className="answer-row">
      <AnswerMark value={value} />
      <span className="grow">{label}{help && <span className="row-help">{help}</span>}</span>
      <strong>{ANSWER_LABELS[value]}</strong>
    </li>
  );
}
