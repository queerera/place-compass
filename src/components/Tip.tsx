"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

/** An info button with a pop-up. Tap to open, or point at it with a mouse. The nearest .has-tip sets its width. */
export function Tip({ label, children }: { label: string; children: React.ReactNode }) {
  const [pinned, setPinned] = useState(false);
  const [over, setOver] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const open = pinned || over;
  useEffect(() => {
    if (!open) return;
    if (pinned) box.current?.scrollIntoView({ block: "nearest" }); // Out from under the bottom bar.
    const close = () => { setPinned(false); setOver(false); };
    const outside = (e: Event) => { if (!wrap.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open, pinned]);
  return (
    <span ref={wrap} onPointerEnter={(e) => { if (e.pointerType === "mouse") setOver(true); }} onPointerLeave={() => setOver(false)}>
      <button type="button" className="icon-button" aria-expanded={open} aria-label={`About ${label}`} onClick={() => setPinned(!pinned)}><Icon name="info" size={22} /></button>
      {open && <span ref={box} className="tip">{children}</span>}
    </span>
  );
}
