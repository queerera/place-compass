import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LISTED_ID, OWN_ID, PLACES } from "@/lib/places";
import { PlaceDetails } from "./PlaceDetails";

type Props = { params: Promise<{ id: string }> };

export const generateStaticParams = () => PLACES.map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: PLACES.find((p) => p.id === id)?.name ?? "Place" };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  // The page itself looks up places added on a device and places from public maps.
  if (!PLACES.some((p) => p.id === id) && !OWN_ID.test(id) && !LISTED_ID.test(id)) notFound();
  return <PlaceDetails id={id} />;
}
