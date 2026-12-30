"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { PhotoLabel } from "./labels";
import { currentId } from "./places";

/** Photos are too big for the storage used for answers, so they have their own. */
export interface Photo {
  id: string;
  placeId: string;
  blob: Blob;
  /** Description for people who can't see the photo. */
  alt: string;
  credit: string;
  /** What the photo points out. Kept beside the picture, not drawn into it, so it can be read aloud and changed. */
  labels?: PhotoLabel[];
}

export const MAX_PHOTOS = 3;
const MAX_SIDE = 1600;
/** The profile photo is kept with the place photos under this name. */
export const ME = "me";

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("place-compass", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("photos", { keyPath: "id" }).createIndex("place", "placeId");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openStore();
  try {
    return await new Promise((resolve, reject) => {
      const change = db.transaction("photos", mode);
      const request = work(change.objectStore("photos"));
      change.oncomplete = () => resolve(request?.result);
      change.onerror = () => reject(change.error);
      change.onabort = () => reject(change.error);
    });
  } finally {
    db.close();
  }
}

export const photosOf = async (placeId: string): Promise<Photo[]> =>
  (await run<Photo[]>("readonly", (store) => store.index("place").getAll(placeId))) ?? [];

/** Remove one place's photos, or every photo. */
export async function clearPhotos(placeId?: string) {
  const ids = placeId ? (await photosOf(placeId)).map((photo) => photo.id) : null;
  await run("readwrite", (store) => { if (ids) ids.forEach((id) => store.delete(id)); else store.clear(); });
  await load();
}

/** Make these the place's photos, in one step so a failure loses nothing. */
export async function savePhotos(placeId: string, photos: Photo[]) {
  const before = await photosOf(placeId);
  await run("readwrite", (store) => {
    before.filter((old) => !photos.some((photo) => photo.id === old.id)).forEach((old) => store.delete(old.id));
    photos.forEach((photo) => store.put({ ...photo, placeId }));
  });
  await load();
}

/**
 * Shrink a photo and save it as a fresh JPEG. That also drops hidden details
 * such as where and when it was taken.
 */
export async function preparePhoto(file: File, maxSide = MAX_SIDE): Promise<Blob> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  return toJpeg(picture, picture.width, picture.height, maxSide).finally(() => picture.close());
}

/** Draw a picture, or the part of the camera's current frame that starts at left, top, into a fresh JPEG. */
export async function toJpeg(picture: CanvasImageSource, width: number, height: number, maxSide = MAX_SIDE, left = 0, top = 0): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const paint = canvas.getContext("2d");
  if (!paint) throw new Error("No canvas");
  paint.fillStyle = "#fff"; // Behind see-through pictures.
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.drawImage(picture, left, top, width, height, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture"))), "image/jpeg", 0.85));
}

// One shared copy of every photo record, so a long list of places reads the store once.
let all: Photo[] | undefined;
let loading = false;
const NONE: Photo[] = [];
const listeners = new Set<() => void>();

async function load() {
  loading = true;
  const found = (await run<Photo[]>("readonly", (store) => store.getAll()).catch(() => NONE)) ?? NONE;
  const moved = found.filter((photo) => currentId(photo.placeId) !== photo.placeId).map((photo) => ({ ...photo, placeId: currentId(photo.placeId) }));
  if (moved.length) await run("readwrite", (store) => { moved.forEach((photo) => store.put(photo)); }).catch(() => {});
  all = found.map((photo) => moved.find((m) => m.id === photo.id) ?? photo);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loading) load();
  return () => { listeners.delete(listener); };
}

/** Undefined while loading. */
export const useAllPhotos = () => useSyncExternalStore(subscribe, () => all, () => undefined);

export function usePhotos(placeId?: string): Photo[] | undefined {
  const photos = useAllPhotos();
  return useMemo(() => photos?.filter((photo) => photo.placeId === placeId), [photos, placeId]);
}
