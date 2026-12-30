import type { Metadata } from "next";
import { Suspense } from "react";
import { AddFlow } from "./AddFlow";

export const metadata: Metadata = { title: "Add answers" };

export default function Page() {
  return <Suspense><AddFlow /></Suspense>;
}
