import type { Metadata, Viewport } from "next";
import { Marcellus, Mukta, Geist_Mono } from "next/font/google";
import "./globals.css";

// Marcellus: classical serif for headings. Mukta: clear Indian-designed sans for text.
const display = Marcellus({ variable: "--font-display-serif", weight: "400", subsets: ["latin", "latin-ext"] });
const body = Mukta({ variable: "--font-sans-body", weight: ["400", "500", "600", "700"], subsets: ["latin", "latin-ext"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "YOGA Accounts",
  description: "Rent, reimbursements and shared expenses for the YOGA community",
  appleWebApp: { capable: true, title: "YOGA", statusBarStyle: "default" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#2b3a57", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        {/* Chrome offers installing the app once, often before React starts: keep the offer for the Install button. */}
        <script dangerouslySetInnerHTML={{ __html: `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__installPrompt=e;dispatchEvent(new Event("installprompt-ready"))});addEventListener("appinstalled",function(){window.__installPrompt=null})` }} />
      </head>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
