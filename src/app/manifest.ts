import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Turbo Rumble",
    short_name: "Turbo Rumble",
    description: "Top-down arcade racing. Drift, boost and bump your way to the podium.",
    start_url: "/",
    display: "standalone",
    orientation: "landscape",
    background_color: "#0a0b0e",
    theme_color: "#0a0b0e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
