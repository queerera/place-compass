"use client";

import { useEffect, useState } from "react";
import { asMember, passOf, Refused } from "./account";
import { KEY, putShared, SUPABASE, type Row } from "./listed";
import type { Photo } from "./photos";

/* Photos that people share. They show right away, and storage gives them out only while the database says so. */

const FILES = `${SUPABASE}/storage/v1/object`;
const headersFor = (pass?: string): Record<string, string> => ({ apikey: KEY, ...(pass && { Authorization: `Bearer ${pass}` }) });
const loaded = new Map<string, Promise<Blob>>();

/** As everyone, or as this person for a photo that others can't see. */
function loadPhoto(id: string, mine: boolean): Promise<Blob> {
  const key = `${id} ${mine}`;
  const known = loaded.get(key);
  if (known) return known;
  const loading = (async () => {
    const answer = await fetch(`${FILES}/authenticated/photos/${id}.jpg`, { headers: headersFor(mine ? await passOf() : undefined), referrerPolicy: "no-referrer" });
    if (!answer.ok) throw new Error(`photo: ${answer.status}`);
    return answer.blob();
  })();
  loaded.set(key, loading);
  loading.catch(() => loaded.delete(key));
  return loading;
}

export function useSharedPhoto(id: string | undefined, mine = false): { blob?: Blob; failed: boolean } {
  const [state, setState] = useState<{ id: string; blob?: Blob; failed: boolean }>();
  useEffect(() => {
    if (!id) return;
    let gone = false;
    loadPhoto(id, mine).then((blob) => { if (!gone) setState({ id, blob, failed: false }); }, () => { if (!gone) setState({ id, failed: true }); });
    return () => { gone = true; };
  }, [id, mine]);
  return state && state.id === id ? state : { failed: false };
}

/** Share a photo with everyone. Gives back the id it has from then on. */
export async function sendPhoto(place: string, photo: Pick<Photo, "blob" | "alt" | "credit">): Promise<string> {
  const id = await asMember("add_photo", { place, alt: photo.alt, credit: photo.credit.slice(0, 80) || null });
  if (typeof id !== "string") throw new Refused("failed");
  const pass = await passOf();
  const answer = await fetch(`${FILES}/photos/${id}.jpg`, { method: "POST", headers: { ...headersFor(pass), "Content-Type": "image/jpeg" }, body: photo.blob }).catch(() => undefined);
  try {
    if (!answer?.ok) throw new Refused("failed");
    const row = await asMember("photo_arrived", { photo: id });
    if (row) putShared(place, row as Row);
    return id;
  } catch (error) {
    await takeBackPhoto(id).catch(() => {}); // Nobody keeps half a photo.
    throw error;
  }
}

/** Take back a photo this person shared. The file goes first, because it can't be removed once its record is gone. */
export async function takeBackPhoto(id: string) {
  await removeFiles([id]);
  await asMember("remove_my_photo", { photo: id });
}

/** Take files out of storage. The database says which ones this person may remove. */
export async function removeFiles(ids: string[]) {
  const pass = await passOf();
  for (const id of ids) {
    const answer = await fetch(`${FILES}/photos/${id}.jpg`, { method: "DELETE", headers: headersFor(pass) });
    // Storage says "not found" for a file that never arrived, and that is fine.
    if (!answer.ok && answer.status !== 404 && !/not.?found/i.test(await answer.text())) throw new Refused("failed");
  }
}
