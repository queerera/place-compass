"use client";

import Link from "next/link";
import { showDay } from "@/lib/dates";
import { usePhotos } from "@/lib/photos";
import { useSharedPhoto } from "@/lib/sharedPhotos";
import { answerSummary, categoriesOf, describeOsm, fullAddress, lastVerified, osmPin, type Place } from "@/lib/places";
import { CategoryPills } from "./CategoryPills";
import { Icon } from "./Icon";
import { PhotoView } from "./PhotoView";
import { Pin } from "./Pin";
import { SaveButton } from "./SaveButton";
import { ShareButton } from "./ShareButton";

/** The picture at the side of a card: the first photo, or the map pin when there is none. */
export function PlaceArt({ place }: { place: Place }) {
  const mine = usePhotos(place.id);
  const shared = useSharedPhoto(mine && !mine.length ? place.photos?.[0]?.id : undefined);
  const blob = mine?.[0]?.blob ?? shared.blob;
  return <div className="tile-art">{blob ? <PhotoView blob={blob} alt="" /> : <Pin place={place} size={64} />}</div>;
}

/** One place in a list. The layout follows Queer Era's place cards. */
export function PlaceTile({ place, children }: { place: Place; children?: React.ReactNode }) {
  const verified = lastVerified(place);
  const osm = osmPin(place);
  return (
    <li className="tile">
      <PlaceArt place={place} />
      <div className="tile-text">
        <h2><Link href={`/places/${place.id}`} className="card-link">{place.name}</Link></h2>
        <p className="with-icon quiet"><Icon name="pin" size={18} />{fullAddress(place)}</p>
        {place.own?.description && <p className="two-lines">{place.own.description}</p>}
        <p>{answerSummary(place)}{verified && <><br />Last checked {showDay(verified)}</>}</p>
        {osm && <p><strong>Not checked here.</strong> OpenStreetMap says: {describeOsm(osm)}</p>}
        {children}
        <CategoryPills categories={categoriesOf(place)} max={2} />
      </div>
      <div className="tile-actions">
        <SaveButton id={place.id} name={place.name} />
        {!place.own && <ShareButton id={place.id} name={place.name} />}
      </div>
    </li>
  );
}
