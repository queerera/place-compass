"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { today } from "@/lib/dates";
import { describeLabels, LABELS, labelName, labelOf, MAX_LABEL, questionsFor, type LabelKind, type PhotoLabel } from "@/lib/labels";
import { MAX_PHOTOS, photosOf, preparePhoto, savePhotos, toJpeg, usePhotos } from "@/lib/photos";
import type { Place } from "@/lib/places";
import { ANSWERS, ANSWER_LABELS, type Answer } from "@/lib/questions";
import { savePlace, useDevice } from "@/lib/store";
import { FRAME_SIDE, toFrame, Tracker } from "@/lib/tracker";
import { AnswerMark } from "./AnswerRow";
import { Icon } from "./Icon";
import { LabeledPicture } from "./LabeledPicture";

interface Shot { blob: Blob; ratio: number; labels: PhotoLabel[]; live: boolean }

/**
 * The camera. Point at an entrance, tap "Entrance", and the label stays on it
 * while the phone moves. After the photo is taken, each label offers the access
 * questions it can answer.
 */
export function PhotoCamera({ place, onClose }: { place: Place; onClose: (saved: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const [shot, setShot] = useState<Shot>();
  const existing = usePhotos(place.id);
  const full = (existing?.length ?? 0) >= MAX_PHOTOS;

  useEffect(() => {
    opener.current = document.activeElement;
    const panel = dialog.current;
    panel?.showModal();
    return () => {
      panel?.close();
      if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
    };
  }, []);
  const close = () => { if (!shot || confirm("Leave without saving this photo?")) onClose(false); };

  return (
    <dialog ref={dialog} className={shot || full ? "camera" : "camera live"} aria-labelledby="camera-title" onCancel={(e) => { e.preventDefault(); close(); }}>
      <div className="camera-head">
        <div className="grow">
          <h2 id="camera-title">{shot ? "Check your photo" : "Add photo"}</h2>
          <p>{place.name}</p>
        </div>
        <button type="button" className="icon-button" aria-label="Close camera" onClick={close}><Icon name="close" /></button>
      </div>
      {!existing ? null : full ? (
        <div className="camera-note">
          <p>This place already has {MAX_PHOTOS} photos, which is the most it can hold. Remove one to make room.</p>
          <Link href={`/add?place=${place.id}`} className="button">Manage photos</Link>
        </div>
      ) : shot ? <Review place={place} shot={shot} onRetake={() => setShot(undefined)} onSaved={() => onClose(true)} />
        : <Live onShot={setShot} />}
    </dialog>
  );
}

type CameraState = "starting" | "on" | "blocked" | "none";

function Live({ onShot }: { onShot: (shot: Shot) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const side = useDevice().prefs.camera;
  const tracker = useRef<Tracker>(undefined);
  tracker.current ??= new Tracker();
  const [state, setState] = useState<CameraState>("starting");
  const [ratio, setRatio] = useState(9 / 16);
  const [labels, setLabels] = useState<PhotoLabel[]>([]);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let stream: MediaStream | undefined;
    let ended = false;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setState("none");
      try {
        const opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (ended) return opened.getTracks().forEach((track) => track.stop());
        stream = opened;
        const view = video.current;
        if (!view) return;
        view.srcObject = opened;
        await view.play();
        if (!ended) setState("on");
      } catch (error) {
        if (!ended) setState((error as DOMException).name === "NotAllowedError" ? "blocked" : "none");
      }
    };
    start();
    return () => {
      ended = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (state !== "on") return;
    const canvas = document.createElement("canvas");
    const paint = canvas.getContext("2d", { willReadFrequently: true });
    let request = 0;
    let seen = -1;
    const look = () => {
      request = requestAnimationFrame(look);
      const view = video.current;
      if (!view?.videoWidth || !paint || view.currentTime === seen) return;
      seen = view.currentTime;
      const scale = FRAME_SIDE / Math.max(view.videoWidth, view.videoHeight);
      const width = Math.round(view.videoWidth * scale), height = Math.round(view.videoHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      paint.drawImage(view, 0, 0, width, height);
      tracker.current!.next(toFrame(paint.getImageData(0, 0, width, height)));
      const spots = tracker.current!.spots();
      if (spots.size) setLabels((now) => now.map((label) => ({ ...label, ...spots.get(label.kind) })));
    };
    look();
    return () => cancelAnimationFrame(request);
  }, [state]);

  const off = state === "blocked" || state === "none";
  const stick = (kind: LabelKind) => {
    const spot = { x: 0.5, y: 0.5 };
    tracker.current!.place(kind, spot);
    setLabels((now) => [...now.filter((label) => label.kind !== kind), { kind, ...spot }]);
    setSaid(kind === "restroom" ? "Restroom labeled. Make sure nobody is in the picture." : `${labelOf(kind).name} labeled. Tap it again to move it.`);
  };
  const take = async () => {
    const view = video.current;
    if (!view?.videoWidth || busy) return;
    setBusy(true);
    // The view fills the screen, so its edges can be cut off. Keep only the part that was on screen.
    const whole = view.getBoundingClientRect(), seen = screen.current!.getBoundingClientRect();
    const part = { x: Math.max(0, (seen.left - whole.left) / whole.width), y: Math.max(0, (seen.top - whole.top) / whole.height), w: Math.min(1, seen.width / whole.width), h: Math.min(1, seen.height / whole.height) };
    const width = view.videoWidth * part.w, height = view.videoHeight * part.h;
    const inside = labels.map((label) => ({ ...label, x: (label.x - part.x) / part.w, y: (label.y - part.y) / part.h })).filter(({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1);
    try {
      onShot({ blob: await toJpeg(view, width, height, undefined, view.videoWidth * part.x, view.videoHeight * part.y), ratio: width / height, labels: inside, live: true });
    } catch {
      setProblem("That photo didn’t work. Please try again.");
      setBusy(false);
    }
  };
  const choose = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const blob = await preparePhoto(file);
      const picture = await createImageBitmap(blob);
      const shape = picture.width / picture.height;
      picture.close();
      onShot({ blob, ratio: shape, labels: [], live: false });
    } catch {
      setProblem("That photo couldn’t be opened. Try a JPEG or PNG photo.");
      setBusy(false);
    }
  };
  const measure = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth, videoHeight } = e.currentTarget;
    if (videoWidth && videoHeight) setRatio(videoWidth / videoHeight);
  };
  const picker = (
    <label className="button secondary small file">Choose photo
      <input type="file" accept="image/*" disabled={busy} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );

  return (
    <div className="camera-live" data-side={side}>
      <div ref={screen} className="camera-view">
        {!off && (
          <LabeledPicture ratio={ratio} labels={labels}>
            <video ref={video} playsInline muted aria-label="Camera view" onLoadedMetadata={measure} onResize={measure} />
            {state === "on" && <span className="aim" aria-hidden="true" />}
          </LabeledPicture>
        )}
      </div>
      <div className="camera-over">
        <p role="status" className="said">{problem || said || (
          state === "starting" ? "Starting the camera…"
          : state === "on" ? "Aim the circle, then tap a label. Leave out faces."
          : state === "blocked" ? "The camera is blocked. You can allow it in your browser’s settings for this site, or choose a photo and label that."
          : "No camera could be opened here. You can choose a photo and label that.")}</p>
        {state === "on" && (
          <ul className="plain rail" aria-label="Labels">
            {LABELS.map(({ kind, name, icon }) => {
              const on = labels.some((label) => label.kind === kind);
              return (
                <li key={kind}>
                  <button type="button" className={on ? "on" : ""} aria-label={on ? `${name}, labeled` : undefined} onClick={() => stick(kind)}><Icon name={icon} size={20} />{name}</button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="shutter-row">
          {picker}
          {state === "on" && <button type="button" className="shutter" aria-label="Take photo" disabled={busy} onClick={take} />}
        </div>
      </div>
    </div>
  );
}

const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const within = (n: number) => Math.min(1, Math.max(0, n));

function Review({ place, shot, onRetake, onSaved }: { place: Place; shot: Shot; onRetake: () => void; onSaved: () => void }) {
  const [labels, setLabels] = useState(shot.labels);
  const [active, setActive] = useState<LabelKind>();
  const [given, setGiven] = useState<Partial<Record<string, Answer>>>({});
  const [typed, setTyped] = useState<string>();
  const [taken, setTaken] = useState(today);
  const [problem, setProblem] = useState<{ id: string; text: string }>();
  const [saving, setSaving] = useState(false);
  const [url, setUrl] = useState<string>();
  const frame = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLParagraphElement>(null);
  const alt = typed ?? describeLabels(labels, place.name);

  useEffect(() => { top.current?.focus(); }, []);
  useEffect(() => {
    const made = URL.createObjectURL(shot.blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [shot.blob]);

  const change = (kind: LabelKind, to: Partial<PhotoLabel>) => setLabels((now) => now.map((label) => (label.kind === kind ? { ...label, ...to } : label)));
  const add = (kind: LabelKind) => {
    setLabels([...labels, { kind, x: 0.5, y: 0.5 }]);
    setActive(kind);
    frame.current?.scrollIntoView({ block: "nearest" });
  };
  const moveTo = (e: React.MouseEvent) => {
    const box = frame.current?.getBoundingClientRect();
    if (active && box) change(active, { x: within((e.clientX - box.left) / box.width), y: within((e.clientY - box.top) / box.height) });
  };
  const nudge = (e: React.KeyboardEvent, label: PhotoLabel) => {
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    setActive(label.kind);
    change(label.kind, { x: within(label.x + step[0] * 0.03), y: within(label.y + step[1] * 0.03) });
  };
  const fail = (id: string, text: string) => {
    setProblem({ id, text });
    setSaving(false);
    document.getElementById(id)?.focus();
  };

  const asked = questionsFor(labels);
  const save = async () => {
    if (labels.some((label) => label.kind === "other" && !label.text?.trim())) return fail("other-text", "Say what the “Other” label points at, or remove it.");
    if (!alt.trim()) return fail("photo-alt", "Describe the photo for people who can’t see it.");
    if (!taken || taken > today()) return fail("photo-day", "Choose the day it was taken. It can’t be in the future.");
    setProblem(undefined);
    setSaving(true);
    try {
      const before = await photosOf(place.id);
      if (before.length >= MAX_PHOTOS) return fail("photo-save", `This place already has ${MAX_PHOTOS} photos.`);
      const kept = labels.map((label) => ({ ...label, text: label.text?.trim() || undefined }));
      await savePhotos(place.id, [...before, { id: crypto.randomUUID().slice(0, 8), placeId: place.id, blob: shot.blob, alt: alt.trim(), credit: "", labels: kept }]);
    } catch {
      return fail("photo-save", "The photo couldn’t be saved on this device. It may be out of space.");
    }
    // Only answers someone tapped just now, for questions still on screen.
    const fresh = Object.entries(given).filter(([key, answer]) => answer && asked.some((q) => q.key === key));
    savePlace(place.id, {
      answers: { ...place.answers, ...Object.fromEntries(fresh) },
      dates: { ...place.dates, ...Object.fromEntries(fresh.map(([key]) => [key, taken])) },
      capacity: place.capacity,
      notes: place.notes,
    });
    onSaved();
  };

  const left = LABELS.filter(({ kind }) => !labels.some((label) => label.kind === kind));
  const error = (id: string) => problem?.id === id && <p id={`${id}-error`} role="alert" className="error">{problem.text}</p>;
  const mark = (id: string) => ({ id, "aria-invalid": problem?.id === id || undefined, "aria-describedby": problem?.id === id ? `${id}-error` : undefined });
  return (
    <div className="review">
      <div className="review-picture">
        <LabeledPicture ratio={shot.ratio} labels={labels} active={active} onPick={(label) => setActive(active === label.kind ? undefined : label.kind)} onKeyDown={nudge} onClick={moveTo} frameRef={frame}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url && <img src={url} alt={alt || "Your photo"} />}
        </LabeledPicture>
      </div>
      <div className="review-body">
        <p ref={top} tabIndex={-1} role="status">{active
          ? `Tap the photo where “${labelName(labels.find((l) => l.kind === active) ?? { kind: active })}” should go, or use the arrow keys.`
          : labels.length ? "Tap a label to move it." : "Add labels to show people what to look for."}</p>
        {labels.length > 0 && (
          <ul className="plain review-labels">
            {labels.map((label) => (
              <li key={label.kind}>
                <Icon name={labelOf(label.kind).icon} size={22} />
                <span className="grow">{label.kind === "other" ? (
                  <><label htmlFor="other-text">What is it?</label>
                    <input {...mark("other-text")} value={label.text ?? ""} maxLength={MAX_LABEL} autoComplete="off" onChange={(e) => change("other", { text: e.target.value })} />{error("other-text")}</>
                ) : <strong>{labelOf(label.kind).name}</strong>}</span>
                <button type="button" className="icon-button" aria-label={`Remove ${labelName(label)} label`} onClick={() => { setLabels(labels.filter((l) => l !== label)); if (active === label.kind) setActive(undefined); top.current?.focus(); }}><Icon name="close" size={22} /></button>
              </li>
            ))}
          </ul>
        )}
        {left.length > 0 && (
          <details className="more-labels" open={labels.length === 0 || undefined}>
            <summary><Icon name="plus" size={20} />Add a label</summary>
            <ul className="plain label-grid">
              {left.map(({ kind, name, icon }) => <li key={kind}><button type="button" onClick={() => add(kind)}><Icon name={icon} size={22} />{name}</button></li>)}
            </ul>
          </details>
        )}
        {asked.length > 0 && (
          <section className="quick" aria-labelledby="quick-title">
            <h3 id="quick-title">While you’re here</h3>
            <p className="quiet">Answer what you know, and skip the rest.</p>
            {asked.map((q) => {
              const now = given[q.key] ?? place.answers[q.key];
              return (
                <fieldset key={q.key}>
                  <legend>{q.ask}</legend>
                  <div className="answer-choices">
                    {ANSWERS.map((a) => (
                      <button key={a} type="button" aria-pressed={now === a} onClick={() => setGiven(given[q.key] === a ? { ...given, [q.key]: undefined } : { ...given, [q.key]: a })}><AnswerMark value={a} size={24} />{ANSWER_LABELS[a]}</button>
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </section>
        )}
        <div className="field">
          <label htmlFor="photo-alt">Describe the photo (required)</label>
          <input {...mark("photo-alt")} value={alt} maxLength={300} autoComplete="off" placeholder="Front door with a ramp on the left" onChange={(e) => setTyped(e.target.value)} />
          {error("photo-alt")}
        </div>
        {!shot.live && (
          <div className="field">
            <label htmlFor="photo-day">When was it taken?</label>
            <input {...mark("photo-day")} type="date" max={today()} value={taken} onChange={(e) => setTaken(e.target.value)} />
            {error("photo-day")}
          </div>
        )}
        {error("photo-save")}
        <div className="button-row">
          <button type="button" id="photo-save" className="button" aria-disabled={saving} onClick={() => { if (!saving) save(); }}>Save photo</button>
          <button type="button" className="button secondary" onClick={onRetake}>{shot.live ? "Retake" : "Start over"}</button>
        </div>
        <p className="quiet">By saving, you confirm this is accurate and that you have the right to share the photo. It stays on this device for now.</p>
      </div>
    </div>
  );
}
