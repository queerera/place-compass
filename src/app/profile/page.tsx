"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { PhotoView } from "@/components/PhotoView";
import { PlaceTile } from "@/components/PlaceTile";
import { ME, preparePhoto, savePhotos, useAllPhotos, usePhotos } from "@/lib/photos";
import { reasonOf, useAccount } from "@/lib/account";
import { countAnswers, hasAnswers, lastVerified } from "@/lib/places";
import { RESTROOM_KEYS } from "@/lib/questions";
import { RUBRIC } from "@/lib/rubric";
import { usePoints } from "@/lib/points";
import { sharePlace, SHARE_PROBLEMS, waitingToShare } from "@/lib/share";
import { MAX_NAME, mergeChecks, setName, useKnown, useDevice } from "@/lib/store";
import { Progress } from "../leaders/Leaders";
import { BadgeCarousel } from "./BadgeCarousel";

export default function Page() {
  const { checks: here, added: addedHere, saved, places: known } = useKnown();
  const { activity } = useAccount();
  // What this person shared from any device, and what is only on this one.
  const checks = { ...activity.checks, ...Object.fromEntries(Object.entries(here).map(([id, check]) => [id, activity.checks[id] ? mergeChecks(check, activity.checks[id]) : check])) };
  const added = [...activity.added, ...addedHere.map((p) => p.id)];
  const places = known.filter((p) => checks[p.id] || added.includes(p.id));
  const photos = useAllPhotos()?.filter((photo) => photo.placeId !== ME).length ?? 0;
  const all = Object.values(checks);
  const count = (keys?: readonly string[]) => all.reduce((sum, check) => sum + countAnswers(check, keys), 0);
  const total = count();
  const restrooms = count(RESTROOM_KEYS);
  const mine = places.sort((a, b) => (lastVerified(b) ?? "").localeCompare(lastVerified(a) ?? ""));
  const days = new Set(all.flatMap((check) => Object.values(check.dates))).size;
  const metrics = [
    { value: total, one: "answer given", many: "answers given" },
    { value: all.filter(hasAnswers).length, one: "place helped", many: "places helped" },
    { value: added.length, one: "place added", many: "places added" },
    { value: photos, one: "photo added", many: "photos added" },
    { value: restrooms, one: "restroom answer", many: "restroom answers" },
    { value: days, one: "day checking places", many: "days checking places" },
    { value: all.filter((check) => check.notes).length, one: "note written", many: "notes written" },
    { value: saved.length, one: "place saved", many: "places saved" },
  ];
  return (
    <div className="page">
      <title>Profile | Place Compass</title>
      <div className="card-head profile-top">
        <h1 className="grow">Profile</h1>
        <Link href="/settings" className="icon-button" aria-label="Settings"><Icon name="gear" size={28} /></Link>
      </div>
      <Person />
      <Sharing />
      {activity.role && <Link href="/admin" className="button secondary">{activity.role === "admin" ? "Open admin" : "Open your local leader tools"}</Link>}
      <h2>Your impact</h2>
      <dl className="metrics">
        {metrics.map(({ value, one, many }) => <div key={many}><dt>{value === 1 ? one : many}</dt><dd>{value}</dd></div>)}
      </dl>
      <YourPoints />
      <BadgeCarousel did={{ restrooms, added: added.length }} />
      <h2>What you’ve checked</h2>
      <ul className="plain topics">
        {RUBRIC.map((section) => {
          const given = count(section.items.map((item) => item.key));
          return (
            <li key={section.key}>
              <p><span className="grow">{section.title}</span><strong>{given}</strong></p>
              <div className="topic-bar" aria-hidden="true"><span style={{ width: `${total ? (given / total) * 100 : 0}%` }} /></div>
            </li>
          );
        })}
      </ul>
      <h2>Places you’ve helped</h2>
      {mine.length === 0 ? (
        <div className="panel"><p>None yet. Pick a place you know and answer a few questions.</p><Link href="/add">Add or update a place</Link></div>
      ) : (
        <ul className="plain tiles">{mine.slice(0, 5).map((p) => <PlaceTile key={p.id} place={p} />)}</ul>
      )}
      {mine.length > 5 && <p>And {mine.length - 5} more.</p>}
    </div>
  );
}

function YourPoints() {
  const { points } = usePoints();
  if (!points) return null;
  return (
    <section aria-labelledby="points-title">
      <h2 id="points-title">Your points</h2>
      <p>{points.leads ? `You are the local leader for ${points.leads.area}. Thank you!` : "Points show how much you’ve helped. They also count toward becoming a local leader."}{points.waiting > 0 && ` ${points.waiting} more will count once an answer is verified, or after two weeks.`}</p>
      <Progress points={points.points} confirmed={points.confirmed} />
      <p><Link href="/leaders">About points and local leaders</Link></p>
    </section>
  );
}

/** Signing in, and sharing what is only on this device. */
function Sharing() {
  const account = useAccount();
  const { checks, added } = useDevice();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const waiting = waitingToShare({ checks, added });
  const count = `${waiting.length} ${waiting.length === 1 ? "place" : "places"}`;
  const share = async () => {
    if (busy) return;
    setBusy(true);
    setMessage("Sharing…");
    let done = 0;
    let problem = "";
    for (const id of waiting) {
      try {
        await sharePlace(id, checks[id] ?? { answers: {}, dates: {} }, added.find((p) => p.id === id));
        done++;
      } catch (error) {
        problem = SHARE_PROBLEMS[reasonOf(error)];
        if (["sign_in", "blocked", "too_many", "failed"].includes(reasonOf(error))) break;
      }
    }
    setBusy(false);
    setMessage([done && `Thank you! ${done} ${done === 1 ? "place is" : "places are"} now shared.`, problem && `Not everything could be shared. ${problem}`].filter(Boolean).join(" "));
  };
  if (account.status === "loading") return null;
  return (
    <>
      {account.status === "out" && (
        <div className="panel">
          <p>{waiting.length ? `What you added about ${count} is only on this device. Sign in to share it with everyone.` : "Sign in to share your answers with everyone."}</p>
          <div className="button-row"><Link href="/sign-in" className="button">Sign in or join</Link></div>
        </div>
      )}
      {account.status === "in" && waiting.length > 0 && (
        <div className="panel">
          <p>What you added about {count} is only on this device. Share it so everyone can use it? Your name isn’t shown. Photos stay here unless you share them from the place’s form.</p>
          <div className="button-row"><button type="button" className="button" aria-disabled={busy} onClick={share}>Share {count}</button></div>
        </div>
      )}
      <p role="status">{message}</p>
    </>
  );
}

/** Photo and display name. Both stay on this device. */
function Person() {
  const { name } = useDevice();
  const photo = usePhotos(ME)?.[0];
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (editing) input.current?.focus();
    else if (was.current) edit.current?.focus();
    was.current = editing;
  }, [editing]);

  const choose = async (file?: File) => {
    if (!file) return;
    try {
      await savePhotos(ME, [{ id: ME, placeId: ME, blob: await preparePhoto(file, 512), alt: "", credit: "" }]);
      setMessage("Photo saved.");
    } catch {
      setMessage("That photo couldn’t be used. Try a JPEG or PNG photo.");
    }
  };

  return (
    <section className="person" aria-label="Your name and photo">
      <div className="avatar">{photo ? <PhotoView blob={photo.blob} alt="Your profile photo" /> : <Icon name="user" size={52} />}</div>
      <div className="grow">
        {editing ? (
          <form className="field" onSubmit={(e) => { e.preventDefault(); setName(input.current?.value ?? ""); setEditing(false); setMessage("Profile saved."); }}>
            <label htmlFor="display-name">Display name</label>
            <input id="display-name" ref={input} defaultValue={name} maxLength={MAX_NAME} autoComplete="nickname" aria-describedby="display-name-hint" />
            <p id="display-name-hint" className="quiet">It doesn’t have to be your legal name.</p>
            <div className="button-row">
              <label className="button secondary small file"><Icon name="camera" size={22} />{photo ? "Change photo" : "Add photo"}
                <input type="file" accept="image/*" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {photo && <button type="button" className="button secondary small" onClick={() => savePhotos(ME, []).then(() => setMessage("Photo removed."))}>Remove photo</button>}
              <button type="submit" className="button small">Done</button>
            </div>
          </form>
        ) : (
          <>
            <p className="big"><strong>{name ?? "Add your name"}</strong></p>
            <p className="quiet">Only on this device</p>
            <button ref={edit} type="button" className="button secondary small" onClick={() => { setEditing(true); setMessage(""); }}>Edit profile</button>
          </>
        )}
        <p role="status">{message}</p>
      </div>
    </section>
  );
}
