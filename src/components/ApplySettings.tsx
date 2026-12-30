"use client";

import { useEffect } from "react";
import { useDevice } from "@/lib/store";

/** Puts the chosen text size on the whole page. */
export function ApplySettings() {
  const { text } = useDevice().prefs;
  useEffect(() => { document.documentElement.dataset.text = text; }, [text]);
  return null;
}
