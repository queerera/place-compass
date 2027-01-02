import type { Metadata } from "next";
import { Suspense } from "react";
import { Admin } from "./Admin";

// Out of search engines even after the app opens to the public.
export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default function Page() {
  return <Suspense><Admin /></Suspense>;
}
