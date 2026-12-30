"use client";

import Link from "next/link";
import { QUESTIONS } from "@/lib/questions";
import { toggleNeed, useDevice } from "@/lib/store";

export default function Page() {
  const { needs } = useDevice();
  return (
    <div className="page">
      <title>My needs | Place Compass</title>
      <h1>My needs</h1>
      <p>Choose what a place must have to work for you.</p>
      <fieldset className="checks">
        <legend className="sr-only">What a place must have</legend>
        {QUESTIONS.map((q) => (
          <label key={q.key}>
            <input type="checkbox" checked={needs.includes(q.key)} onChange={() => toggleNeed(q.key)} />
            {q.label}
          </label>
        ))}
      </fieldset>
      <p className="panel">Your needs stay on this device. We never see them.</p>
      <Link href="/" className="button">Show places</Link>
    </div>
  );
}
