import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PLACES } from "@/lib/places";
import { PlaceDetails } from "./PlaceDetails";

type Props = { params: Promise<{ id: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => PLACES.map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: PLACES.find((p) => p.id === id)?.name };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  if (!PLACES.some((p) => p.id === id)) notFound();
  return <PlaceDetails id={id} />;
}
