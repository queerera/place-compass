import { pinSrc, type Place } from "@/lib/places";

/** Decorative: the text beside it always gives the same answers in words. */
export function Pin({ place, size = 52 }: { place: Place; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={pinSrc(place)} alt="" width={size} height={size} className="pin" />;
}
