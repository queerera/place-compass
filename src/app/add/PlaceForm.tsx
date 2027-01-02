"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AnswerMark } from "@/components/AnswerRow";
import { Icon } from "@/components/Icon";
import { LocationPicker, type Spot } from "@/components/LocationPicker";
import { PhotoView } from "@/components/PhotoView";
import { Tip } from "@/components/Tip";
import { isDay, showDay, today } from "@/lib/dates";
import { MAX_PHOTOS, preparePhoto, savePhotos, usePhotos, type Photo } from "@/lib/photos";
import { countAnswers, OWN_ID, searchPlaces, type Check, type OwnPlace, type Place } from "@/lib/places";
import { ANSWERS, ANSWER_LABELS } from "@/lib/questions";
import { ALIGNMENTS, CAPACITY, CATEGORIES, DAYS, REQUIRED_SECTIONS, RUBRIC, RUBRIC_KEYS, SOCIALS, type Day, type DayHours } from "@/lib/rubric";
import { findShared, lastSpot, useSearch } from "@/lib/listed";
import { reasonOf, useAccount } from "@/lib/account";
import { webLink } from "@/lib/parse";
import { sharePlace, SHARE_PROBLEMS } from "@/lib/share";
import { sendPhoto, takeBackPhoto } from "@/lib/sharedPhotos";
import { savePlace, withPlaces } from "@/lib/store";

type Draft = Omit<OwnPlace, "id" | "lon" | "lat"> & { spot?: Spot };
interface Problem { id: string; text: string }

const newId = (prefix = "") => prefix + crypto.randomUUID().slice(0, 8);
const BLANK: Draft = { name: "", description: "", address: "", categories: [], social: {}, hours: {}, alwaysOpen: false };

/** The Queer Era submission form, for a new place or for a place that is already here. */
export function PlaceForm({ place, places }: { place?: Place; places: Place[] }) {
  const account = useAccount();
  // Only the person who added a place describes it. Places from public maps keep their names and addresses.
  const describes = !place || OWN_ID.test(place.id) || (Boolean(place.own) && account.activity.added.includes(place.id));
  const [draft, setDraft] = useState<Draft>(() => (place?.own ? { ...place.own, spot: [place.own.lon, place.own.lat] } : BLANK));
  const isNamed = !place && draft.name.trim().length > 3;
  const [spot] = useState(lastSpot);
  const alike = useSearch(isNamed ? draft.name : "", draft.spot ? { lon: draft.spot[0], lat: draft.spot[1] } : spot);
  const [fromPlace, setFromPlace] = useState(Boolean(place?.own?.alignment));
  const [answers, setAnswers] = useState(place?.answers ?? {});
  const [changed, setChanged] = useState("");
  const [capacity, setCapacity] = useState(place?.capacity?.toString() ?? "");
  const [notes, setNotes] = useState(place?.notes ?? "");
  const [checked, setChecked] = useState(today);
  const [recheck, setRecheck] = useState(false);
  const [newPhotos, setNewPhotos] = useState<Photo[]>();
  const [sharePhotos, setSharePhotos] = useState(false);
  const [certified, setCertified] = useState(false);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [failed, setFailed] = useState("");
  const [savedId, setSavedId] = useState<string>();
  const [outcome, setOutcome] = useState<{ shared?: boolean; problem?: string; staysShared?: boolean; waits?: "place" | "note"; sent?: number; unsent?: boolean }>({});
  const [saving, setSaving] = useState(false);
  const dirty = useRef(false);
  const summary = useRef<HTMLDivElement>(null);
  const thanks = useRef<HTMLHeadingElement>(null);

  const stored = usePhotos(place?.id);
  const photos = newPhotos ?? stored ?? [];
  const unsent = photos.filter((p) => !p.sent);
  const mustCertify = !place || newPhotos !== undefined || sharePhotos;
  const set = (change: Partial<Draft>) => {
    dirty.current = true;
    setDraft((now) => ({ ...now, ...change }));
  };
  const setPhotos = (list: Photo[]) => {
    dirty.current = true;
    setNewPhotos(list);
  };

  useEffect(() => { if (problems.length || failed) summary.current?.focus(); }, [problems, failed]);
  useEffect(() => { if (savedId) thanks.current?.focus(); }, [savedId]);
  // Don't let a long form disappear by accident.
  useEffect(() => {
    const leaving = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    const link = (e: MouseEvent) => {
      const to = (e.target as Element).closest?.("a[href]");
      if (!dirty.current || !to || to.getAttribute("href")?.startsWith("#") || to.getAttribute("target")) return;
      if (confirm("Leave without saving? Your answers here will be lost.")) dirty.current = false;
      else {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", leaving);
    document.addEventListener("click", link, true);
    return () => {
      window.removeEventListener("beforeunload", leaving);
      document.removeEventListener("click", link, true);
    };
  }, []);

  const number = capacity.trim() ? Number(capacity) : undefined;
  const check: Check = { answers, dates: {}, capacity: number, notes: notes.trim() || undefined };
  const had = (key: string) => (key === CAPACITY ? place?.capacity : place?.answers[key]);
  const has = (key: string) => (key === CAPACITY ? number : answers[key]);
  const answeredBefore = place ? countAnswers(place) : 0;

  /** Each tap moves to the next answer, and after the last one back to not set. */
  const rotate = (key: string, label: string) => {
    const { [key]: now, ...rest } = answers;
    const next = ANSWERS[now ? ANSWERS.indexOf(now) + 1 : 0];
    dirty.current = true;
    setAnswers(next ? { ...rest, [key]: next } : rest);
    setChanged(`${label}: ${next ? ANSWER_LABELS[next] : "not set"}`);
  };

  const findProblems = () => {
    const found: Problem[] = [];
    const need = (ok: unknown, id: string, text: string) => { if (!ok) found.push({ id, text }); };
    if (describes) {
      need(draft.name.trim(), "name", "Add the place’s name.");
      need(draft.description.trim(), "description", "Add a short description.");
      need(draft.address.trim(), "address", "Add the street address.");
      need(draft.spot, "spot", "Choose the location on the map.");
      need(draft.categories.length, "category", "Add at least one category.");
      need(!draft.website?.trim() || webLink(draft.website), "website", "Check the website address.");
      for (const { key, label, ...more } of SOCIALS) {
        need("base" in more || !draft.social[key]?.trim() || webLink(draft.social[key]), key, `Use a full link for ${label}.`);
      }
      if (!draft.alwaysOpen) for (const day of DAYS) {
        const hours = draft.hours[day];
        need(!hours || (hours.start && hours.end && !hours.start2 === !hours.end2), `${day}-start`, `Finish the hours for ${day}.`);
      }
    }
    if (!place) for (const section of RUBRIC.filter((s) => REQUIRED_SECTIONS.includes(s.key))) {
      need(countAnswers(check, section.items.map((i) => i.key)), section.items[0].key, `Answer at least one question in ${section.title}.`);
    }
    need(number === undefined || (Number.isInteger(number) && number > 0), CAPACITY, "Venue capacity must be a whole number.");
    need(isDay(checked) && checked <= today(), "checked", "Choose the day you checked. It can’t be in the future.");
    photos.forEach((photo, i) => need(photo.alt.trim(), `alt-${photo.id}`, `Describe photo ${i + 1}.`));
    need(!mustCertify || certified, "certified", "Tick the box to say this is accurate.");
    return found;
  };

  /** Send the photos for review, and take back the ones that were removed here. */
  const settlePhotos = async (id: string) => {
    let problem = false;
    for (const gone of stored?.filter((p) => p.sent && !photos.some((other) => other.id === p.id)) ?? []) await takeBackPhoto(gone.sent!).catch(() => { problem = true; });
    if (!sharePhotos) return { unsent: problem };
    const list = photos.map((p) => ({ ...p, alt: p.alt.trim(), credit: p.credit.trim() }));
    let sent = 0;
    for (const photo of list.filter((p) => !p.sent)) {
      try {
        photo.sent = await sendPhoto(id, photo);
        sent++;
      } catch {
        problem = true;
      }
    }
    await savePhotos(id, list).catch(() => {});
    return { sent, unsent: problem };
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const found = findProblems();
    setFailed("");
    setProblems(found);
    if (found.length) return;
    for (const key of RUBRIC_KEYS) {
      if (has(key) === undefined) continue;
      const day = has(key) !== had(key) || recheck ? checked : place?.dates[key];
      if (day) check.dates[key] = day;
    }
    const id = place?.id ?? newId("my-");
    try {
      if (newPhotos) await savePhotos(id, newPhotos.map((p) => ({ ...p, alt: p.alt.trim(), credit: p.credit.trim() })));
    } catch {
      setFailed("Your photos couldn’t be saved on this device, so nothing was saved yet. Remove the photos and try again.");
      return;
    }
    const { spot, ...about } = draft;
    const own = describes && spot ? {
      ...about, id, lon: spot[0], lat: spot[1], name: about.name.trim(), description: about.description.trim(), address: about.address.trim(),
      website: webLink(about.website), phone: about.phone?.trim() || undefined, alignment: fromPlace ? about.alignment : undefined,
      social: Object.fromEntries(SOCIALS.map(({ key, ...more }) => {
        const given = about.social[key]?.trim();
        return [key, "base" in more ? given?.replace(/^@/, "") : webLink(given)];
      }).filter(([, value]) => value)),
    } : undefined;
    // Kept here first, so nothing is lost if sharing fails.
    savePlace(id, check, own);
    dirty.current = false;
    if (account.status !== "in") return setSavedId(id);
    setSaving(true);
    const cleared = [...RUBRIC_KEYS.filter((key) => had(key) !== undefined && has(key) === undefined), ...(place?.notes && !check.notes ? ["notes"] : [])];
    try {
      const sharedId = await sharePlace(id, check, own, cleared);
      const now = findShared(sharedId);
      const pictures = await settlePhotos(sharedId);
      setOutcome({ shared: true, ...pictures, waits: now?.waiting ? "place" : check.notes && now?.notes !== check.notes ? "note" : undefined, staysShared: cleared.some((key) => (key === "notes" ? now?.notes : key === CAPACITY ? now?.capacity : now?.answers[key]) !== undefined) });
      setSavedId(sharedId);
    } catch (error) {
      setOutcome({ problem: SHARE_PROBLEMS[reasonOf(error)] });
      setSavedId(id);
    }
  };

  const name = place && !describes ? place.name : draft.name;
  if (savedId) {
    return (
      <div className="page">
        <h1 ref={thanks} tabIndex={-1}>Thank you</h1>
        {outcome.waits === "place" ? <p>What you added about {name} is sent. Someone on our team looks at each person’s first place, and then everyone can see it. Your name isn’t shown with it.</p>
          : outcome.shared ? <p>What you added about {name} is now shared with everyone. Your name isn’t shown with it.</p>
          : outcome.problem ? <p>{name} is saved on this device, but it isn’t shared yet. {outcome.problem} You can share it later from your profile.</p>
          : <p>{name} is saved on this device. Sign in to share it with everyone.</p>}
        {outcome.staysShared && <p>An answer you cleared still shows, because someone else gave it too.</p>}
        {outcome.waits === "note" && <p>Your note shows after someone on our team has looked at it. We do that for each person’s first note.</p>}
        {Boolean(outcome.sent) && <p>{outcome.sent === 1 ? "Your photo is" : `Your ${outcome.sent} photos are`} sent. {outcome.sent === 1 ? "It shows" : "They show"} after someone on our team has looked at {outcome.sent === 1 ? "it" : "them"}.</p>}
        {outcome.unsent && <p>Not all photo changes reached us. Your photos are still on this device, so you can try again from this place’s form.</p>}
        {outcome.shared && !outcome.sent && !outcome.unsent && unsent.length > 0 && <p>Your photos stay on this device.</p>}
        <div className="button-row">
          {!outcome.shared && !outcome.problem && <Link href="/sign-in" className="button">Sign in to share</Link>}
          <Link href={`/places/${savedId}`} className={`button${outcome.shared || outcome.problem ? "" : " secondary"}`}>See {name}</Link>
          <Link href="/add" className="button secondary">Add or update another</Link>
        </div>
      </div>
    );
  }

  const wrong = (id: string) => problems.find((p) => p.id === id)?.text;
  const field = (id: string, hint?: boolean) => ({
    id, "aria-invalid": wrong(id) ? true : undefined,
    "aria-describedby": [hint && `${id}-hint`, wrong(id) && `${id}-error`].filter(Boolean).join(" ") || undefined,
  });
  const error = (id: string) => wrong(id) && <p id={`${id}-error`} className="error">{wrong(id)}</p>;
  const similar = isNamed ? withPlaces(searchPlaces(places, draft.name), alike.places).slice(0, 3) : [];

  return (
    <form className="page place-form" noValidate onSubmit={save} onChange={() => { dirty.current = true; }}>
      <Link href={place ? `/places/${place.id}` : "/add"} className="back"><Icon name="back" size={22} />{place ? place.name : "All places"}</Link>
      <h1>{place ? `Update ${place.name}` : "Add a new place"}</h1>
      <p>Answer what you know and skip the rest. {!place && "Anything marked required must be filled in."}</p>

      {account.status === "out" && (
        <div className="panel">
          <p>You’re not signed in, so what you save stays on this device. Sign in to share it with everyone.</p>
          <Link href={`/sign-in?next=${place && !OWN_ID.test(place.id) ? `/add?place=${place.id}` : "/add?new=1"}`}>Sign in to share</Link>
        </div>
      )}

      {(problems.length > 0 || failed) && (
        <div ref={summary} tabIndex={-1} className="problems" role="group" aria-labelledby="problems-title">
          <h2 id="problems-title">{failed ? "Not saved" : problems.length === 1 ? "One thing to fix" : `${problems.length} things to fix`}</h2>
          {failed && <p>{failed}</p>}
          <ul>
            {problems.map((p) => (
              <li key={p.id}>
                <a href={`#${p.id}`} onClick={(e) => {
                  e.preventDefault();
                  const target = document.getElementById(p.id);
                  const group = target?.closest("details");
                  if (group) group.open = true;
                  target?.focus();
                  target?.scrollIntoView({ block: "center" });
                }}>{p.text}</a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {describes && (
        <>
          <h2>About the place</h2>
          <div className="field">
            <label htmlFor="name">Name (required)</label>
            <input {...field("name")} value={draft.name} maxLength={120} autoComplete="off" onChange={(e) => set({ name: e.target.value })} />
            {error("name")}
            {similar.length > 0 && (
              <div className="panel">
                <p>Is it one of these? You can update it instead.</p>
                {similar.map((p) => <Link key={p.id} href={`/add?place=${p.id}`}>{p.name}, {p.address}</Link>)}
              </div>
            )}
          </div>
          <div className="field">
            <label htmlFor="description">Description (required)</label>
            <textarea {...field("description")} rows={4} maxLength={2000} value={draft.description} onChange={(e) => set({ description: e.target.value })} />
            {error("description")}
          </div>
          <div className="field">
            <label htmlFor="address">Street address (required)</label>
            <p id="address-hint" className="quiet">Include the town and state.</p>
            <input {...field("address", true)} value={draft.address} maxLength={200} autoComplete="off" onChange={(e) => set({ address: e.target.value })} />
            {error("address")}
          </div>
          <div className="field" id="spot" tabIndex={-1} role="group" aria-labelledby="spot-label">
            <strong id="spot-label">Location on the map (required)</strong>
            <p className="quiet">Tap the entrance, or move the map until the pin is on it.</p>
            <LocationPicker value={draft.spot} onChange={(spot) => set({ spot })} />
            {error("spot")}
          </div>
          <CategoryPicker chosen={draft.categories} onChange={(categories) => set({ categories })} props={field("category")} />
          {error("category")}

          <details className="fold">
            <summary><span className="grow"><strong>Hours of operation</strong><span>Optional</span></span><Icon name="down" /></summary>
            <label className="tick"><input type="checkbox" checked={draft.alwaysOpen} onChange={(e) => set({ alwaysOpen: e.target.checked })} />Open 24 hours, every day</label>
            {!draft.alwaysOpen && DAYS.map((day) => (
              <DayRow key={day} day={day} hours={draft.hours[day]} error={error(`${day}-start`)}
                onChange={(hours) => set({ hours: { ...draft.hours, [day]: hours } })}
                usual={DAYS.map((d) => draft.hours[d]).filter((h) => h?.start && h.end).at(-1)} />
            ))}
          </details>
          <details className="fold">
            <summary><span className="grow"><strong>Website, phone and social media</strong><span>Optional</span></span><Icon name="down" /></summary>
            <div className="field">
              <label htmlFor="website">Website</label>
              <input {...field("website")} inputMode="url" autoComplete="off" value={draft.website ?? ""} onChange={(e) => set({ website: e.target.value })} />
              {error("website")}
            </div>
            <div className="field">
              <label htmlFor="phone">Public phone number</label>
              <input {...field("phone")} type="tel" autoComplete="off" value={draft.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} />
            </div>
            {SOCIALS.map(({ key, label, ...more }) => (
              <div key={key} className="field">
                <label htmlFor={key}>{label} {"base" in more ? "username" : "link"}</label>
                <input {...field(key)} autoComplete="off" value={draft.social[key] ?? ""} onChange={(e) => set({ social: { ...draft.social, [key]: e.target.value } })} />
                {error(key)}
              </div>
            ))}
          </details>
          {account.status !== "in" && <label className="tick"><input type="checkbox" checked={fromPlace} onChange={(e) => setFromPlace(e.target.checked)} />I own, run or work for this place</label>}
          {account.status !== "in" && fromPlace && (
            <div className="field">
              <label htmlFor="alignment">Queer alignment</label>
              <p id="alignment-hint" className="quiet">{ALIGNMENTS.find((a) => a.value === draft.alignment)?.help ?? "Optional. Only people from the place can set this."}</p>
              <select {...field("alignment", true)} value={draft.alignment ?? ""} onChange={(e) => set({ alignment: e.target.value || undefined })}>
                <option value="">Not set</option>
                {ALIGNMENTS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </div>
          )}
        </>
      )}

      <section className="wellbeing" aria-labelledby="wellbeing-title">
        <h2 id="wellbeing-title">Accessibility & Wellbeing{!place && <span className="star" aria-hidden="true"> *</span>}</h2>
        <p className="quiet">
          Help visitors understand what this place offers. Tap a question to change its answer.
          {!place && ` At least one answer is required in ${RUBRIC.filter((s) => REQUIRED_SECTIONS.includes(s.key)).map((s) => s.title).join(" and in ")}.`}
        </p>
        <ul className="plain key" aria-label="Answers, in order">
          {ANSWERS.map((a) => <li key={a} className={`key-${a}`}><AnswerMark value={a} size={20} />{ANSWER_LABELS[a]}</li>)}
          <li><AnswerMark value="not_set" size={20} />Not set</li>
        </ul>
        <p role="status" className="sr-only">{changed}</p>
        {RUBRIC.map((section) => {
          const done = section.items.filter((item) => has(item.key) !== undefined).length;
          return (
            <details key={section.key} className={`rainbow rainbow-${section.key}`}>
              <summary>
                <strong>{section.title}</strong>
                {done > 0 && <span className="done"><span aria-hidden="true">[{done}]</span><span className="sr-only">, {done} answered</span></span>}
                <Icon name="down" size={22} />
              </summary>
              <ul className="plain">
                {section.items.map(({ key, label, help }) => {
                  const value = answers[key] ?? "not_set";
                  return (
                    <li key={key} className="question has-tip">
                      {key === CAPACITY ? (
                        <>
                          <span className="number" aria-hidden="true">#</span>
                          <label htmlFor={key} className="grow">{label}</label>
                          <input {...field(key)} inputMode="numeric" autoComplete="off" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
                        </>
                      ) : (
                        <button type="button" id={key} aria-describedby={wrong(key) && `${key}-error`} className="answer-button" onClick={() => rotate(key, label)}>
                          <AnswerMark value={value} size={28} />
                          <span className="grow">{label}<span className="sr-only">: </span></span>
                          <span className="sr-only">{value === "not_set" ? "not set" : ANSWER_LABELS[value]}</span>
                        </button>
                      )}
                      <Tip label={label}>{help}{place?.dates[key] && <><br /><strong>Last checked {showDay(place.dates[key])}</strong></>}</Tip>
                      {error(key)}
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
        <div className="field">
          <label htmlFor="notes">Additional accessibility notes</label>
          <textarea {...field("notes")} rows={3} maxLength={2000} placeholder="Any other accessibility information visitors should know…" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </section>
      <div className="field">
        <label htmlFor="checked">When did you check this?</label>
        <p id="checked-hint" className="quiet">This becomes the “last checked” date for the answers you add or change.</p>
        <input {...field("checked", true)} type="date" max={today()} value={checked} onChange={(e) => setChecked(e.target.value)} />
        {error("checked")}
      </div>
      {answeredBefore > 0 && (
        <label className="tick"><input type="checkbox" checked={recheck} onChange={(e) => setRecheck(e.target.checked)} />I checked the earlier answers too, and they are still right</label>
      )}

      <PhotoPicker photos={photos} onChange={setPhotos} field={field} error={error} />
      {account.status === "in" && unsent.length > 0 && (
        <>
          <label className="tick"><input type="checkbox" checked={sharePhotos} onChange={(e) => setSharePhotos(e.target.checked)} />Share {unsent.length === 1 ? "this photo" : "these photos"} with everyone</label>
          <p className="quiet">Someone on our team looks at every photo first. Without the tick, photos stay on this device.</p>
        </>
      )}

      {mustCertify && (
        <>
          <label className="tick">
            <input type="checkbox" {...field("certified")} checked={certified} onChange={(e) => setCertified(e.target.checked)} />
            This is accurate as far as I know, and I have the right to share any photos I added (required)
          </label>
          {error("certified")}
        </>
      )}
      <button type="submit" className="button" aria-disabled={saving}>{saving ? "Sharing…" : account.status === "in" ? (place ? "Share changes" : "Share place") : place ? "Save changes" : "Save place"}</button>
      <p className="quiet">{account.status === "in" ? "Everyone can see what you share. Your name isn’t shown with it." : "Saved on this device only."} Read the <Link href="/submissions" target="_blank">submission policy</Link>.</p>
    </form>
  );
}

function CategoryPicker({ chosen, onChange, props }: { chosen: string[]; onChange: (list: string[]) => void; props: object }) {
  const [next, setNext] = useState("");
  return (
    <div className="field">
      <label htmlFor="category">Categories (required)</label>
      <div className="add-row">
        <select {...props} value={next} onChange={(e) => setNext(e.target.value)}>
          <option value="">Choose a category</option>
          {CATEGORIES.filter((c) => !chosen.includes(c)).map((c) => <option key={c}>{c}</option>)}
        </select>
        <button type="button" className="button secondary small" onClick={() => { if (next) onChange([...chosen, next]); setNext(""); }}>Add category</button>
      </div>
      {chosen.length > 0 && (
        <ul className="plain chips" aria-label="Chosen categories">
          {chosen.map((c) => (
            <li key={c}>
              <button type="button" aria-label={`Remove ${c}`} onClick={() => { onChange(chosen.filter((other) => other !== c)); document.getElementById("category")?.focus(); }}>{c}<Icon name="close" size={18} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DayRow({ day, hours, usual, onChange, error }: { day: Day; hours?: DayHours; usual?: DayHours; onChange: (hours?: DayHours) => void; error: React.ReactNode }) {
  const time = (key: keyof DayHours, label: string) => (
    <label>
      <span aria-hidden="true">{label}</span><span className="sr-only">{day} {label.toLowerCase()}{key.endsWith("2") && ", second hours"}</span>
      <input type="time" id={`${day}-${key}`} value={hours?.[key] ?? ""} onChange={(e) => hours && onChange({ ...hours, [key]: e.target.value })} />
    </label>
  );
  return (
    <div className="day">
      {/* A newly opened day starts with the last hours entered, since most days match. */}
      <label className="tick"><input type="checkbox" checked={Boolean(hours)} onChange={(e) => onChange(e.target.checked ? { ...(usual ?? { start: "", end: "" }) } : undefined)} />{day}</label>
      {hours && (
        <div className="times">
          {time("start", "Opens")}{time("end", "Closes")}
          {hours.start2 === undefined
            ? <button type="button" className="text-button" onClick={() => onChange({ ...hours, start2: "", end2: "" })}>Add second hours<span className="sr-only"> for {day}</span></button>
            : <>{time("start2", "Opens")}{time("end2", "Closes")}<button type="button" className="text-button" onClick={() => onChange({ start: hours.start, end: hours.end })}>Remove second hours<span className="sr-only"> for {day}</span></button></>}
        </div>
      )}
      {error}
    </div>
  );
}

function PhotoPicker({ photos, onChange, field, error }: {
  photos: Photo[];
  onChange: (photos: Photo[]) => void;
  field: (id: string, hint?: boolean) => object;
  error: (id: string) => React.ReactNode;
}) {
  const [message, setMessage] = useState("");
  const room = MAX_PHOTOS - photos.length;
  const add = async (files: File[]) => {
    setMessage("Getting your photos ready…");
    const ready: Photo[] = [];
    for (const file of files.slice(0, room)) {
      try {
        ready.push({ id: newId(), placeId: "", blob: await preparePhoto(file), alt: "", credit: "" });
      } catch {
        setMessage(`${file.name} couldn’t be opened. Try a JPEG or PNG photo.`);
        continue;
      }
    }
    if (ready.length) {
      onChange([...photos, ...ready]);
      setMessage(files.length > room ? `Only ${MAX_PHOTOS} photos fit, so some were left out.` : `${ready.length} ${ready.length === 1 ? "photo" : "photos"} added. Please describe ${ready.length === 1 ? "it" : "each one"}.`);
    }
  };
  const edit = (id: string, change: Partial<Photo>) => onChange(photos.map((p) => (p.id === id ? { ...p, ...change } : p)));
  return (
    <section className="field" aria-labelledby="photos-title">
      <h2 id="photos-title">Photos</h2>
      <p id="photos-hint">Up to {MAX_PHOTOS}. Entrances, ramps, doorways and restrooms help most. Please leave out people’s faces. Photos stay on this device unless you choose to share them.</p>
      {photos.length > 0 && (
        <ul className="plain photo-list">
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <PhotoView blob={photo.blob} alt={photo.alt || `Photo ${i + 1}`} />
              <div className="field">
                <label htmlFor={`alt-${photo.id}`}>Describe photo {i + 1} (required)</label>
                <input {...field(`alt-${photo.id}`)} value={photo.alt} maxLength={300} autoComplete="off" placeholder="Front door with a ramp on the left" onChange={(e) => edit(photo.id, { alt: e.target.value })} />
                {error(`alt-${photo.id}`)}
                <label htmlFor={`credit-${photo.id}`}>Photo credit</label>
                <input id={`credit-${photo.id}`} value={photo.credit} maxLength={80} autoComplete="off" onChange={(e) => edit(photo.id, { credit: e.target.value })} />
                {photo.sent && <p className="quiet">You shared this photo. Removing it here takes it back. To change its description, remove it and add it again.</p>}
                <button type="button" className="text-button" onClick={() => { onChange(photos.filter((p) => p.id !== photo.id)); setMessage(`Photo ${i + 1} removed.`); document.getElementById("photos")?.focus(); }}>Remove photo {i + 1}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <label className={`button secondary file${room ? "" : " full"}`}>
        <Icon name="camera" />{room ? "Add photos" : "No room for more photos"}
        <input id="photos" type="file" accept="image/*" multiple disabled={!room} aria-describedby="photos-hint" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) add(files); }} />
      </label>
      <p role="status">{message}</p>
    </section>
  );
}
