import type { Metadata } from "next";
import { Leaders } from "./Leaders";

export const metadata: Metadata = { title: "Local leaders" };

export default function Page() {
  return <Leaders />;
}
