"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnswerMark } from "@/components/AnswerRow";
import { CategoryPills } from "@/components/CategoryPills";
import { DirectionsLink } from "@/components/DirectionsLink";
import { Icon } from "@/components/Icon";
import { IconKey } from "@/components/IconKey";
import { PhotoView } from "@/components/PhotoView";
import { Pin } from "@/components/Pin";
import { SaveButton } from "@/components/SaveButton";
import { ReportPhoto, ReportPlace } from "@/components/ReportPlace";
import { ShareButton } from "@/components/ShareButton";
import { Tip } from "@/components/Tip";
import { reasonOf, useAccount } from "@/lib/account";
import { showDay } from "@/lib/dates";
import { openNow, showHours } from "@/lib/hours";
import { pinOf, useOsmFacts } from "@/lib/osmFacts";
import { sharedLoaded, useMergedInto } from "@/lib/listed";
import { usePhotos } from "@/lib/photos";
import { useSharedPhoto } from "@/lib/sharedPhotos";
import { answerSummary, categoriesOf, fullAddress, hasAnswers, lastVerified, OWN_ID, type OwnPlace, type Place } from "@/lib/places";
import { ANSWERS, ANSWER_LABELS, QUESTIONS } from "@/lib/questions";
import { ALIGNMENTS, CAPACITY, DAYS, RUBRIC, SOCIALS } from "@/lib/rubric";
import { removeSharedPlace, SHARE_PROBLEMS } from "@/lib/share";
import { removeOwnPlace, usePlace, useReady } from "@/lib/store";

/** The order follows Queer Era's place page: photos, categories, name, details, then access answers. */
export function PlaceDetails({ id }: { id: string }) {
  const { place, needs, status: listed } = usePlace(id);
  const ready = useReady();
  const account = useAccount();
  const name = place?.name;
  const into = useMergedInto(!OWN_ID.test(id) && (place ? place.goneOn : listed !== "loading") ? id : undefined);
  useEffect(() => { if (name) document.title = `${name} | Place Compass`; }, [name]);
  if (!place && !OWN_ID.test(id)) {
    return (
      <div className="page">
        <h1>{listed === "loading" ? "Loading…" : listed === "failed" ? "This place couldn’t be loaded" : "This place isn’t on the map anymore"}</h1>
        {listed !== "loading" && into && <p>It was here twice. <Link href={`/places/${into}`}>Open the page that stayed</Link></p>}
        {listed !== "loading" && <Link href="/" className="button">Find a place</Link>}
      </div>
    );
  }
  if (!place) {
    return (
      <div className="page">
        <h1>{ready ? "This place isn’t on this device" : "Loading…"}</h1>
        {ready && <><p>It was added on another device and never shared, or it has been removed or shared since.</p><Link href="/" className="button">Find a place</Link></>}
      </div>
    );
  }
  const unmet = QUESTIONS.filter((q) => needs.includes(q.key) && place.answers[q.key] !== "yes");
  const { own } = place;
  const onlyHere = OWN_ID.test(id);
  const alignment = ALIGNMENTS.find((a) => a.value === own?.alignment);

  return (
    <div className="page place-page">
      <Link href="/" className="back"><Icon name="back" size={22} />All places</Link>
      <Gallery place={place} />
      <CategoryPills categories={categoriesOf(place)} />
      <div className="card-head">
        <h1 className="grow">{place.name}</h1>
        <SaveButton id={place.id} name={place.name} />
        {!onlyHere && <ShareButton id={place.id} name={place.name} />}
      </div>
      {place.goneOn && (into
        ? <div className="panel"><strong>This place was on the map twice</strong><Link href={`/places/${into}`}>Open the page that stayed</Link></div>
        : <div className="panel"><strong>This place has closed</strong><p>It closed by {showDay(place.goneOn)}, and it’s no longer on the map.</p></div>)}
      {place.waiting && <div className="panel"><strong>Waiting for review</strong><p>Only you can see this place for now. Someone on our team looks at each person’s first place before everyone sees it.</p></div>}
      {!place.waiting && account.activity.waitingNotes.includes(id) && <div className="panel"><strong>Your note is waiting for review</strong><p>Others can’t see it yet. Someone on our team looks at each person’s first note.</p></div>}
      <div className="boxes">
        <div className="box">
          <p className="with-icon"><Icon name="pin" size={20} />{fullAddress(place)}</p>
          <DirectionsLink place={place} />
        </div>
        {own?.phone && <div className="box"><p className="with-icon"><Icon name="phone" size={20} /><a href={`tel:${own.phone.replace(/[^\d+]/g, "")}`}>{own.phone}</a></p></div>}
      </div>
      {own && <OpenHours own={own} />}
      {alignment && (
        <div>
          <h2>Queer affirming status</h2>
          <p><span className="pill pill-0">{alignment.label}</span></p>
          <p className="quiet">{alignment.help}</p>
        </div>
      )}
      {own?.description && <div><h2>About</h2><p className="as-typed">{own.description}</p></div>}
      {own && <Links own={own} />}
      {needs.length > 0 && (
        <div className="panel">
          <strong>Meets {needs.length - unmet.length} of your {needs.length} needs</strong>
          {unmet.length > 0 && <p>Not confirmed: {unmet.map((q) => q.label.toLowerCase()).join(", ")}.</p>}
          <Link href="/needs">Change my needs</Link>
        </div>
      )}
      <AccessBox place={place} />
      <OsmBox id={place.id} />
      {!place.goneOn && <Link href={`/add?place=${place.id}`} className="button">{hasAnswers(place) ? "Update answers or photos" : "Add answers or photos"}</Link>}
      {place.listed && <Source id={place.id} />}
      <p className="quiet">Answers come from the community. They are not legal ADA findings.</p>
      {account.activity.role && !onlyHere && <p><Link href={`/admin?view=place&id=${place.id}`}>Open in admin</Link></p>}
      {!onlyHere && !place.waiting && <ReportPlace id={place.id} name={place.name} />}
      {(onlyHere || account.activity.added.includes(id)) && <RemovePlace id={place.id} name={place.name} />}
    </div>
  );
}

/** The page of an OpenStreetMap place, where anyone can correct it. */
function osmLink(id: string) {
  const [, letter, number] = /^osm-([nwr])(\d+)$/.exec(id) ?? [];
  return letter && `https://www.openstreetmap.org/${{ n: "node", w: "way", r: "relation" }[letter]}/${number}`;
}

/** Where a place from public maps comes from, and where to correct it. */
function Source({ id }: { id: string }) {
  const link = osmLink(id);
  if (!link) return <p className="quiet">The name and location come from <a href="https://overturemaps.org">Overture Maps</a>. The place may have moved or closed.</p>;
  return <p className="quiet">The name and location come from <a href={link}>OpenStreetMap</a>, where anyone can correct them. The place may have moved or closed.</p>;
}

interface Shot { id: string; alt: string; credit: string; blob?: Blob; /** Who else can see it. */ note?: string; /** Someone else shared it. */ theirs?: boolean }

/** This person's own photos first, and then the shared ones that everyone sees. */
function Gallery({ place }: { place: Place }) {
  const mine = usePhotos(place.id);
  const osm = pinOf(useOsmFacts(place.id));
  const [index, setIndex] = useState(0);
  const shared = place.photos ?? [];
  const shots: Shot[] = mine ? [
    ...mine.filter((p) => !shared.some((other) => other.id === p.sent)).map((p) => ({ ...p, note: p.sent ? (sharedLoaded() ? "Others can’t see this photo." : undefined) : "This photo is only on this device." })),
    ...shared.map((p) => ({ ...p, theirs: !mine.some((own) => own.sent === p.id) })),
  ] : [];
  const shot = shots[index] ?? shots[0];
  if (!shot) return <div className="hero hero-empty"><Pin place={{ ...place, osm }} size={96} /><p>No photos yet</p></div>;
  return (
    <div>
      <figure className="hero">
        <Shown shot={shot} alt={shot.alt} />
        {shot.credit && <figcaption>Photo: {shot.credit}</figcaption>}
      </figure>
      {shot.note && <p className="quiet">{shot.note}</p>}
      {shots.length > 1 && (
        <div className="thumbs">
          {shots.map((s, i) => (
            <button key={s.id} type="button" aria-pressed={s === shot} aria-label={`Show photo ${i + 1}: ${s.alt}`} onClick={() => setIndex(i)}><Shown shot={s} alt="" /></button>
          ))}
        </div>
      )}
      {shot.theirs && <ReportPhoto key={shot.id} id={shot.id} alt={shot.alt} place={place.id} />}
    </div>
  );
}

function Shown({ shot, alt }: { shot: Shot; alt: string }) {
  const { blob, failed } = useSharedPhoto(shot.blob ? undefined : shot.id);
  const picture = shot.blob ?? blob;
  return picture ? <PhotoView blob={picture} alt={alt} /> : failed && alt ? <p className="photo-missing">This photo couldn’t be loaded: {alt}</p> : null;
}

function OpenHours({ own }: { own: OwnPlace }) {
  if (!own.alwaysOpen && !Object.values(own.hours).some(Boolean)) return null;
  const open = own.alwaysOpen || openNow(own.hours);
  return (
    <details className="fold">
      <summary><Icon name="clock" size={22} /><span className="grow"><strong>Hours of operation</strong><span className={open ? "open" : "closed"}>{open ? "Open now" : "Closed now"}</span></span><Icon name="down" /></summary>
      {own.alwaysOpen ? <p>Open 24 hours, every day</p> : (
        <dl className="hours">{DAYS.map((day) => <div key={day}><dt>{day}</dt><dd>{showHours(own.hours[day])}</dd></div>)}</dl>
      )}
    </details>
  );
}

function Links({ own }: { own: OwnPlace }) {
  const links = [
    ...(own.website ? [{ label: own.website.replace(/^https?:\/\/(www\.)?|\/$/g, ""), href: own.website }] : []),
    ...SOCIALS.flatMap(({ key, label, ...more }) => {
      const given = own.social[key];
      if (!given) return [];
      return ["base" in more ? { label: `${label}: @${given}`, href: more.base + encodeURIComponent(given) } : { label, href: given }];
    }),
  ];
  if (!links.length) return null;
  return (
    <div className="box">
      <h2>Links and social</h2>
      <ul className="plain">{links.map(({ label, href }) => <li key={href}><a className="with-icon tap" href={href} target="_blank" rel="noopener noreferrer"><Icon name="link" size={20} />{label}</a></li>)}</ul>
    </div>
  );
}

function AccessBox({ place }: { place: Place }) {
  const checked = lastVerified(place);
  const verified = Object.keys(place.verified ?? {}).length;
  const has = (key: string) => (key === CAPACITY ? place.capacity !== undefined : place.answers[key] !== undefined);
  return (
    <section className="access" aria-labelledby="access-title">
      <div className="access-head">
        <Pin place={place} size={64} />
        <div>
          <h2 id="access-title">Accessibility & Wellbeing</h2>
          <p>{checked ? <><strong>Last checked {showDay(checked)}</strong><br /></> : <><strong>Not checked yet</strong><br /></>}{answerSummary(place)}{verified > 0 && `, ${verified} verified`}</p>
        </div>
      </div>
      <IconKey />
      <ul className="plain legend" aria-hidden="true">{ANSWERS.map((a) => <li key={a}><AnswerMark value={a} size={22} />{ANSWER_LABELS[a]}</li>)}</ul>
      {RUBRIC.map((section) => {
        const given = section.items.filter((item) => has(item.key));
        const open = section.items.filter((item) => !has(item.key));
        return (
          <div key={section.key} className="access-group">
            <h3>{section.title}</h3>
            {given.length > 0 && <ul className="plain two-columns">{given.map((item) => <AnswerItem key={item.key} item={item} place={place} />)}</ul>}
            {open.length > 0 && (
              <details className="unanswered">
                <summary>{open.length} not answered yet<Icon name="down" size={20} /></summary>
                <ul>{open.map((item) => <li key={item.key}>{item.label}</li>)}</ul>
              </details>
            )}
          </div>
        );
      })}
      {place.notes && <div><h3>Notes</h3><p className="as-typed">{place.notes}</p></div>}
    </section>
  );
}

function AnswerItem({ item, place }: { item: { key: string; label: string; help: string }; place: Place }) {
  const value = place.answers[item.key];
  const day = place.dates[item.key];
  const verified = place.verified?.[item.key];
  const imported = !verified && place.imported?.includes(item.key);
  return (
    <li className="answer-row has-tip">
      {value ? <AnswerMark value={value} /> : <span className="number" aria-hidden="true">#</span>}
      <span className="grow">{item.label}: <strong>{value ? ANSWER_LABELS[value] : place.capacity}</strong>{verified && <span className="verified"><Icon name="check" size={16} />Verified</span>}{imported && <span className="from-list">From another list, not checked here</span>}</span>
      <Tip label={item.label}>{item.help}{day && <><br /><strong>Last checked {showDay(day)}</strong></>}{verified && <><br /><strong>Verified {showDay(verified)}</strong>: two people agree, or our team or a local leader confirmed it.</>}</Tip>
    </li>
  );
}

/** What OpenStreetMap says. It stays apart from people's answers and never counts as one. */
function OsmBox({ id }: { id: string }) {
  const found = useOsmFacts(id);
  // The box arrives after the page, so a link to it from the map has to scroll here itself.
  useEffect(() => { if (found && location.hash === "#osm-title") document.getElementById("osm-title")?.scrollIntoView(); }, [found]);
  if (!found) return null;
  return (
    <section className="box osm" aria-labelledby="osm-title">
      <h2 id="osm-title">From OpenStreetMap</h2>
      <p>Nobody here has checked this. It isn’t counted in the answers above.</p>
      {found.facts.length > 0 && (
        <ul className="plain two-columns">
          {found.facts.map(({ key, label, help, value }) => (
            <li key={key} className="answer-row has-tip">
              <AnswerMark value={value} />
              <span className="grow">{label}: <strong>{ANSWER_LABELS[value]}</strong></span>
              <Tip label={`${label} on OpenStreetMap`}>{help}</Tip>
            </li>
          ))}
        </ul>
      )}
      {found.note && <p>About wheelchair access: “{found.note}”</p>}
      <p className="quiet">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. <a href={osmLink(id)}>Their record</a> was last edited {showDay(found.edited)}, but these facts may be older.</p>
    </section>
  );
}

function RemovePlace({ id, name }: { id: string; name: string }) {
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const router = useRouter();
  const remove = async () => {
    try {
      if (!OWN_ID.test(id)) await removeSharedPlace(id);
      router.push("/");
      await removeOwnPlace(id);
    } catch (error) {
      setProblem(SHARE_PROBLEMS[reasonOf(error)].replace("to share it", "to remove it"));
    }
  };
  if (!asking) return <button type="button" className="text-button" onClick={() => setAsking(true)}>Remove this place</button>;
  return (
    <div className="panel" role="group" aria-label="Confirm removing">
      <p>Remove {name}, its answers and its photos? This can’t be undone.</p>
      <p role="status" className="error">{problem}</p>
      <div className="button-row">
        <button type="button" className="button" onClick={remove}>Remove it</button>
        <button type="button" className="button secondary" autoFocus onClick={() => setAsking(false)}>Keep it</button>
      </div>
    </div>
  );
}
