"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import type { Place } from "@/lib/places";
import { PhotoCamera } from "./PhotoCamera";
import { Icon } from "./Icon";

/** The button that opens the camera for a place. */
export function AddPhoto({ place }: { place: Place }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <>
      <button type="button" className="button secondary small" aria-haspopup="dialog" onClick={() => { setSaved(false); setOpen(true); }}>
        <Icon name="camera" size={20} />Add photo<span className="sr-only"> of {place.name}</span>
      </button>
      {/* The card around it is a live region, so this is read aloud. */}
      {saved && <p className="photo-saved"><Icon name="check" size={20} />Photo saved on this device</p>}
      {/* Outside the card, so that swiping in the camera doesn't close the card. */}
      {open && createPortal(<PhotoCamera place={place} onClose={(done) => { setOpen(false); setSaved(done); }} />, document.body)}
    </>
  );
}
