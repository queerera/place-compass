"use client";

import { useState } from "react";
import { PhotoView } from "@/components/PhotoView";
import { changeAdmin, useAdmin, when, type AdminPhoto } from "@/lib/admin";
import { removeFiles, useSharedPhoto } from "@/lib/sharedPhotos";
import { Act, By, Empty, Load, Missing, Pager, PlaceLink, Tabs } from "./parts";

const KINDS = [{ value: "shown", label: "On show" }, { value: "hidden", label: "Hidden" }] as const;

export function Photos() {
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("shown");
  const [page, setPage] = useState(0);
  const list = useAdmin<AdminPhoto[]>("admin_photos", { kind, page });
  return (
    <>
      <h1>Photos</h1>
      <p>Photos show as soon as someone shares them, newest first here. You don’t have to check them all, because people can report one. Hide faces, license plates, private papers, and photos that aren’t the person’s own.</p>
      <Tabs label="Which photos" value={kind} options={KINDS} onChange={(k) => { setKind(k); setPage(0); }} />
      <Load from={list}>{(photos) => (
        <>
          {photos.length === 0 && <Empty>{kind === "shown" ? "No shared photos yet." : "No hidden photos."}</Empty>}
          <ul className="plain items">{photos.map((p) => <li key={p.id} className="item"><PhotoItem photo={p} after={list.reload} /></li>)}</ul>
          <Pager page={page} full={photos.length === 30} go={setPage} />
        </>
      )}</Load>
    </>
  );
}

function PhotoItem({ photo: p, after }: { photo: AdminPhoto; after: () => void }) {
  const [alt, setAlt] = useState(p.alt);
  return (
    <>
      <h2><PlaceLink place={p.place} /></h2>
      <ReportedPhoto photo={p} />
      <p className="quiet">Sent {when(p.at)}.<By who={p.by} /></p>
      <div className="button-row start">
        {p.hidden ? (
          <Act danger label="Delete for good" confirm="Delete it" done="Deleted." after={after} help={<p><strong>This can’t be undone.</strong> To show the photo again instead, undo the hiding in the activity log.</p>}
            run={async () => { await removeFiles([p.id]); await changeAdmin("admin_delete_photo", { photo: p.id }); }} />
        ) : (
          <>
            <HidePhoto id={p.id} after={after} />
            <Act label="Change the description" confirm="Save it" done="Description changed." after={after} help={<p>People who can’t see the photo rely on it.</p>}
              run={async () => (alt.trim() ? changeAdmin("admin_describe_photo", { photo: p.id, alt: alt.trim() }) : new Missing("Describe the photo."))}>
              <div className="field"><label htmlFor={`alt-${p.id}`}>Description</label><textarea id={`alt-${p.id}`} rows={2} maxLength={300} value={alt} onChange={(e) => setAlt(e.target.value)} /></div>
            </Act>
          </>
        )}
      </div>
    </>
  );
}

/** The photo with its words, as admins see it, also when it is hidden. */
export function ReportedPhoto({ photo: p }: { photo: Pick<AdminPhoto, "id" | "alt" | "credit" | "hidden"> }) {
  const { blob, failed } = useSharedPhoto(p.id, true);
  return (
    <>
      <div className="review-photo">{blob ? <PhotoView blob={blob} alt={p.alt} /> : <p>{failed ? "The photo couldn’t be loaded." : "Loading the photo…"}</p>}</div>
      <p>Description: {p.alt}</p>
      {(p.credit || p.hidden) && <p className="quiet">{p.credit && `Credit: ${p.credit}. `}{p.hidden && "This photo is hidden."}</p>}
    </>
  );
}

export function HidePhoto({ id, after }: { id: string; after: () => void }) {
  return <Act label="Hide this photo" confirm="Hide it" reason="needed" done="Hidden. You can undo this in the activity log." after={after} help={<p>Nobody else will see it. Open reports about it are closed too.</p>}
    run={(reason) => changeAdmin("admin_hide_photo", { photo: id, reason })} />;
}
