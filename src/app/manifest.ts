import type { MetadataRoute } from "next";
import { DESCRIPTION } from "@/lib/site";

/** The name and icon when someone adds the app to their home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Place Compass",
    short_name: "Place Compass",
    description: DESCRIPTION,
    start_url: "/",
    display: "minimal-ui",
    theme_color: "#0E4A43",
    background_color: "#EFF4F2",
    icons: [
      { src: "/icons/app-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/app-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/app-cut-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
