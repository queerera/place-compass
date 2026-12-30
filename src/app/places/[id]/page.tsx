import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { currentId, LISTED_ID, OWN_ID, SHARED_ID } from "@/lib/places";
import { PlaceDetails } from "./PlaceDetails";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "Place" };

export default async function Page({ params }: Props) {
  const { id } = await params;
  if (currentId(id) !== id) permanentRedirect(`/places/${currentId(id)}`);
  // The page itself looks up places added on a device, shared places and places from public maps.
  if (!OWN_ID.test(id) && !LISTED_ID.test(id) && !SHARED_ID.test(id)) notFound();
  return <PlaceDetails id={id} />;
}
