import { ANSWER_LABELS, type AnswerValue } from "@/lib/questions";

interface Mark { fill: string; stroke: string; dash?: string; sign?: string; ink?: string }
/** The same icons as Queer Era's (AnswerMark.jsx in queer-era-app). The red is as bright as the blue. Change both together. */
const MARKS: Record<AnswerValue, Mark> = {
  yes: { fill: "#0B4F9E", stroke: "#0B4F9E", sign: "M8.5 14.5L12.5 18.5L20 10.5", ink: "#FFFFFF" },
  no: { fill: "#A11515", stroke: "#A11515", sign: "M9.5 9.5L18.5 18.5M18.5 9.5L9.5 18.5", ink: "#FFFFFF" },
  sometimes: { fill: "#FFB31A", stroke: "#FFB31A", sign: "M8 15.4C10.2 11.2 12.4 11.8 14 14S17.8 16.8 20 12.6", ink: "#1B1F27" },
  unsure: { fill: "#EEF0F3", stroke: "#5B6472", dash: "4 3", sign: "M10.8 11.2A3.2 3.2 0 1 1 15.6 14C14.4 14.7 14 15.2 14 16.4M14 19.9V20.1", ink: "#4A5261" },
  not_set: { fill: "none", stroke: "#5B6472", dash: "4 3" },
};

/** Each answer has its own sign, so none relies on color. Always put the answer in words beside it. */
export function AnswerMark({ value, size = 26 }: { value: AnswerValue; size?: number }) {
  const { fill, stroke, dash, sign, ink } = MARKS[value];
  return (
    <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden="true" className="icon">
      <circle cx="14" cy="14" r="12.5" fill={fill} stroke={stroke} strokeWidth="2" strokeDasharray={dash} />
      {sign && <path d={sign} fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

export function AnswerRow({ label, value = "not_set" }: { label: string; value?: AnswerValue }) {
  return (
    <li className="answer-row">
      <AnswerMark value={value} />
      <span className="grow">{label}</span>
      <strong>{ANSWER_LABELS[value]}</strong>
    </li>
  );
}
