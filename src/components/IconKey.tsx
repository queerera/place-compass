import { ANSWER_LABELS, type Answer } from "@/lib/questions";
import { AnswerMark } from "./AnswerRow";
import { Icon } from "./Icon";

const ANSWER_KEY: [Answer, string][] = [
  ["yes", "The place has this."],
  ["no", "The place doesn’t have this."],
  ["sometimes", "It depends on the day, the event or the part of the building. Check with the place first."],
  ["unsure", "Someone looked, but couldn’t tell."],
];

const PIN_KEY = [
  ["cafe-step-free", "Blue circle: step-free entrance"],
  ["cafe-sometimes", "Yellow diamond: varies, or only partly"],
  ["cafe-steps", "White square: not step-free"],
  ["cafe-step-free-unchecked", "Dashed: what OpenStreetMap says about wheelchair access"],
  ["cafe-unknown", "Small, gray and dashed: nothing known yet"],
  ["cafe-unknown-restroom", "Toilet: has restrooms"],
  ["cafe-unknown-restroom-accessible", "Dark toilet badge: accessible restroom"],
  ["cafe-unknown-restroom-all-gender", "Square toilet badge: all-gender restroom"],
  ["cafe-unknown-restroom-accessible-all-gender", "Dark square toilet badge: accessible and all-gender restrooms"],
];

const KIND_KEY = [
  ["cafe-step-free", "Cafe"],
  ["food-step-free", "Food and drinks"],
  ["shop-step-free", "Shop"],
  ["arts-step-free", "Arts and events"],
  ["library-step-free", "Library or learning"],
  ["community-step-free", "Community"],
  ["clinic-step-free", "Clinic"],
  ["park-step-free", "Park or outdoors"],
  ["transit-step-free", "Transit"],
];

function Pins({ pins }: { pins: string[][] }) {
  return (
    <ul className="plain pin-key two-columns">
      {pins.map(([pin, words]) => (
        // eslint-disable-next-line @next/next/no-img-element
        <li key={words} className="with-icon"><img src={`/pins/${pin}.svg`} alt="" width={48} height={48} loading="lazy" />{words}</li>
      ))}
    </ul>
  );
}

export function PinKey() {
  return <Pins pins={PIN_KEY} />;
}

/** Explains the answers and the pins, folded away until someone opens it. */
export function IconKey() {
  return (
    <details className="fold icon-key">
      <summary><Icon name="info" size={22} /><strong className="grow">What the icons mean</strong><Icon name="down" /></summary>
      <div>
        <h3>Answers</h3>
        <ul className="plain two-columns">
          {ANSWER_KEY.map(([answer, words]) => <li key={answer} className="with-icon"><AnswerMark value={answer} /><span><strong>{ANSWER_LABELS[answer]}:</strong> {words}</span></li>)}
        </ul>
        <h3>Map pins</h3>
        <PinKey />
        <h3>Pictures on the pins</h3>
        <Pins pins={KIND_KEY} />
      </div>
    </details>
  );
}
