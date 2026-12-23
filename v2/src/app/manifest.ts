import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MonPleinElec — Comparateur de recharge VE",
    short_name: "MonPleinElec",
    description:
      "Comparez le coût et le temps de recharge de vos grands trajets en véhicule électrique en France, avec ou sans abonnement.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#f6f4ee",
    theme_color: "#1b5b3d",
    lang: "fr",
    categories: ["travel", "utilities"],
    icons: [
      {
        src: "/icons/icon-192.png?v=2",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
