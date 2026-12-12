import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "YOGA Accounts",
    short_name: "YOGA",
    description: "Rent, reimbursements and shared expenses",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f6f2",
    theme_color: "#2b3a57",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
