"use client";

import { useEffect, useRef, type RefObject } from "react";

const CLOSE_AFTER = 72; // pixels
const FLICK = 0.5; // pixels per millisecond

/**
 * Lets people swipe a panel down to close it. The panel also needs a close
 * button, because not everyone can swipe.
 */
export function useSwipeDown(ref: RefObject<HTMLElement | null>, onClose: () => void, active = true) {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    const panel = ref.current;
    if (!panel || !active) return;
    let start: { x: number; y: number; time: number } | null = null;
    let moved = 0;

    const settle = () => {
      panel.style.transition = "";
      panel.style.transform = "";
      start = null;
      moved = 0;
    };
    const down = (e: TouchEvent) => {
      // A panel that is scrolled partway scrolls back up first.
      if (e.touches.length !== 1 || panel.scrollTop > 0) return settle();
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: e.timeStamp };
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const y = e.touches[0].clientY - start.y;
      if (!moved && (y <= 6 || Math.abs(e.touches[0].clientX - start.x) > y)) return;
      if (e.cancelable) e.preventDefault();
      moved = Math.max(0, y);
      panel.style.transition = "none";
      panel.style.transform = `translateY(${moved}px)`;
    };
    const up = (e: TouchEvent) => {
      const closing = start && moved && (moved > CLOSE_AFTER || moved / (e.timeStamp - start.time) > FLICK);
      settle();
      if (closing) close.current();
    };
    panel.addEventListener("touchstart", down, { passive: true });
    panel.addEventListener("touchmove", move, { passive: false });
    panel.addEventListener("touchend", up);
    panel.addEventListener("touchcancel", settle);
    return () => {
      panel.removeEventListener("touchstart", down);
      panel.removeEventListener("touchmove", move);
      panel.removeEventListener("touchend", up);
      panel.removeEventListener("touchcancel", settle);
    };
  }, [ref, active]);
}
