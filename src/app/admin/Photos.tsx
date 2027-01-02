"use client";

import { useState } from "react";
import { PhotoView } from "@/components/PhotoView";
import { changeAdmin, useAdmin, when, type AdminPhoto } from "@/lib/admin";
import { removeFiles, useSharedPhoto } from "@/lib/sharedPhotos";
import { Act, By, Empty, Load, Missing, Pager, PlaceLink, Tabs } from "./parts";

const KINDS = [{ value: "waiting", label: "To review" }, { value: "shown", label: "On show" }, { value: "hidden", label: "Hidden" }] as const;

export function Photos() {
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("waiting");
  const [page, setPage] = useState(0);
  const list = useAdmin<AdminPhoto[]>("admin_photos", { kind, page });
  return (
    <>
      <h1>Photos</h1>
      <p>Every photo waits for a look. Don’t approve faces, license plates, private papers, or photos that aren’t the person’s own.</p>
      <Tabs label="Which photos" value={kind} options={KINDS} onChange={(k) => { setKind(k); setPage(0); }} />
      <Load from={list}>{(photos) => (
        <>
          {photos.length === 0 && <Empty>{kind === "waiting" ? "No photos to review." : "None."}</Empty>}
          <ul className="plain items">{photos.map((p) => <li key={p.id} className="item"><PhotoItem photo={p} kind={kind} after={list.reload} /></li>)}</ul>
          <Pager page={page} full={photos.length === 30} go={setPage} />
        </>
      )}</Load>
    </>
  );
}

function PhotoItem({ photo: p, kind, after }: { photo: AdminPhoto; kind: string; after: () => void }) {
  const { blob, failed } = useSharedPhoto(p.id, true);
  const [alt, setAlt] = useState(p.alt);
  return (
    <>
      <h2><PlaceLink place={p.place} /></h2>
      <div className="review-photo">{blob ? <PhotoView blob={blob} alt={p.alt} /> : <p>{failed ? "The photo couldn’t be loaded." : "Loading the photo…"}</p>}</div>
      <p>Description: {p.alt}</p>
      <p className="quiet">{p.credit && `Credit: ${p.credit}. `}Sent {when(p.at)}.<By who={p.by} /></p>
      <div className="button-row start">
        {kind === "waiting" && (
          <Act label="Approve" done="Approved. Everyone can see the photo now." after={after} help={<p>Check that the description fits. People who can’t see the photo rely on it.</p>}
            run={async () => (alt.trim() ? changeAdmin("admin_decide_photo", { photo: p.id, approve: true, reason: null, alt: alt.trim() }) : new Missing("Describe the photo."))}>
            <div className="field"><label htmlFor={`alt-${p.id}`}>Description</label><textarea id={`alt-${p.id}`} rows={2} maxLength={300} value={alt} onChange={(e) => setAlt(e.target.value)} /></div>
          </Act>
        )}
        {kind !== "hidden" ? (
          <Act label={kind === "waiting" ? "Don’t show it" : "Hide it"} confirm="Hide it" reason="needed" done="Hidden. You can undo this in the activity log." after={after}
            run={(reason) => changeAdmin("admin_decide_photo", { photo: p.id, approve: false, reason, alt: null })} />
        ) : (
          <Act danger label="Delete for good" confirm="Delete it" done="Deleted." after={after} help={<p><strong>This can’t be undone.</strong> To show the photo again instead, undo the hiding in the activity log.</p>}
            run={async () => { await removeFiles([p.id]); await changeAdmin("admin_delete_photo", { photo: p.id }); }} />
        )}
      </div>
    </>
  );
}
