"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";

interface Did { restrooms: number; added: number }

const BADGES: { file: string; name: string; how: string; earned?: (did: Did) => boolean }[] = [
  { file: "first-place", name: "First Place", how: "Add your first place", earned: (did) => did.added > 0 },
  { file: "restroom-scout", name: "Restroom Scout", how: "Answer a restroom question", earned: (did) => did.restrooms > 0 },
  { file: "fact-checker", name: "Fact Checker", how: "Confirm other people’s answers" },
  { file: "town-starter", name: "Town Starter", how: "Add the first places in a town" },
  { file: "fresh-eyes", name: "Fresh Eyes", how: "Re-check older answers" },
];

/** Swipe it, scroll it with the arrow keys, or use the buttons. It never moves by itself. */
export function BadgeCarousel({ did }: { did: Did }) {
  const track = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const look = () => {
    const el = track.current;
    if (el) setEnds({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 4 });
  };
  useEffect(() => {
    look();
    window.addEventListener("resize", look);
    return () => window.removeEventListener("resize", look);
  }, []);
  const move = (way: 1 | -1) => {
    const el = track.current;
    const card = el?.firstElementChild as HTMLElement | null;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el && card) el.scrollBy({ left: way * (card.offsetWidth + 12), behavior: calm ? "auto" : "smooth" });
  };
  const count = BADGES.filter((badge) => badge.earned?.(did)).length;
  return (
    <section aria-labelledby="badges-title" className="carousel">
      <div className="card-head">
        <div className="grow"><h2 id="badges-title">Badges</h2><p className="quiet">{count} of {BADGES.length} earned</p></div>
        {/* aria-disabled keeps keyboard focus in place at either end. */}
        <button type="button" className="icon-button" aria-label="Previous badges" aria-disabled={ends.start} onClick={() => move(-1)}><Icon name="back" /></button>
        <button type="button" className="icon-button" aria-label="Next badges" aria-disabled={ends.end} onClick={() => move(1)}><Icon name="next" /></button>
      </div>
      <ul ref={track} className="plain badges" tabIndex={0} aria-label="Badges" onScroll={look}>
        {BADGES.map(({ file, name, how, earned }) => {
          const has = earned?.(did) ?? false;
          return (
            <li key={file} className={has ? "earned" : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/badges/${file}.svg`} alt="" width={112} height={112} className={has ? undefined : "locked"} />
              <strong>{name}</strong>
              <span>{how}</span>
              <span className="badge-state">{has ? "Earned" : "Not yet"}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
