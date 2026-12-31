"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/Icon";
import { useSwipeDown } from "@/components/useSwipeDown";
import { QUESTIONS, type QuestionKey } from "@/lib/questions";

export function FilterSheet({ open, onClose, filters, onFlip, hasNeeds, useNeeds, onUseNeeds, onClear, count, unchecked }: {
  open: boolean;
  onClose: () => void;
  filters: QuestionKey[];
  onFlip: (key: QuestionKey) => void;
  hasNeeds: boolean;
  useNeeds: boolean;
  onUseNeeds: () => void;
  onClear: () => void;
  count: number;
  /** How many of them only OpenStreetMap vouches for. */
  unchecked: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useSwipeDown(dialog, onClose);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    // The browser closes a dialog on Escape and returns focus to the filter button.
    <dialog ref={dialog} className="sheet filter-sheet" aria-labelledby="filter-title" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div className="sheet-body">
        <span className="grabber" aria-hidden="true" />
        <div className="card-head">
          <h2 id="filter-title" className="grow">Show only places with</h2>
          <button type="button" className="icon-button" aria-label="Close filters" onClick={onClose}><Icon name="close" /></button>
        </div>
        <fieldset className="checks">
          <legend className="sr-only">Show only places with</legend>
          {hasNeeds && (
            <label><input type="checkbox" checked={useNeeds} onChange={onUseNeeds} />Everything in my needs</label>
          )}
          {QUESTIONS.map((q) => (
            <label key={q.key}><input type="checkbox" checked={filters.includes(q.key)} onChange={() => onFlip(q.key)} />{q.label}</label>
          ))}
        </fieldset>
        <p className="quiet">{unchecked > 0 && `${unchecked.toLocaleString("en-US")} of these ${unchecked === 1 ? "is" : "are"} not checked here. `}Filters also use facts from OpenStreetMap. Those places have dashed pins, and nobody here has checked them.</p>
        <div className="button-row">
          <button type="button" className="button" onClick={onClose}>Show {count.toLocaleString("en-US")} {count === 1 ? "place" : "places"}</button>
          <button type="button" className="button secondary" onClick={onClear}>Clear filters</button>
        </div>
        <Link href="/needs" className="back">{hasNeeds ? "Edit my needs" : "Save my needs for next time"}</Link>
      </div>
    </dialog>
  );
}
