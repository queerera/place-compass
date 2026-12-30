"use client";

import { useState } from "react";
import { Icon } from "./Icon";

export function ShareButton({ id, name }: { id: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${location.origin}/places/${id}`;
    try {
      if (navigator.share) return await navigator.share({ title: name, url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      // The person closed the share menu.
    }
  };
  return (
    <span className="share">
      <button type="button" className="icon-button" aria-label={`Share ${name}`} onClick={share}><Icon name="share" size={24} /></button>
      {copied && <span role="status" className="copied">Link copied</span>}
    </span>
  );
}
