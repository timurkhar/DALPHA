import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DALPHA | Where Alpha?",
    short_name: "DALPHA",
    description: "Evidence-backed social and on-chain crypto research.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#202022",
    theme_color: "#202022",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
