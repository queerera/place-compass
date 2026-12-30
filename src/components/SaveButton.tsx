"use client";

import { toggleSaved, useDevice } from "@/lib/store";
import { Icon } from "./Icon";

export function SaveButton({ id, name }: { id: string; name: string }) {
  const on = useDevice().saved.includes(id);
  return (
    <button type="button" className="icon-button" aria-pressed={on} aria-label={`Save ${name}`} onClick={() => toggleSaved(id)}>
      <Icon name="save" size={26} filled={on} />
    </button>
  );
}
