import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

/** Applique le thème mémorisé avant le premier rendu pour éviter tout flash clair/sombre. */
const THEME_INIT_SCRIPT = `(function(){try{if(localStorage.getItem("monpleinelec:theme")==="dark"){document.documentElement.dataset.theme="dark";}}catch(e){}})();`;

export const metadata: Metadata = {
  title: "MonPleinElec — Comparateur de coût de recharge VE",
  description:
    "Comparez le coût et le temps de recharge de vos grands trajets en véhicule électrique en France, avec ou sans abonnement, optimisé selon la courbe de charge.",
  applicationName: "MonPleinElec",
  appleWebApp: {
    capable: true,
    title: "MonPleinElec",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon.svg?v=2", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1b5b3d",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="fr"
      data-theme="light"
      suppressHydrationWarning
      className={`${inter.variable} ${jakarta.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <a href="#main-content" className="skip-link">
          Aller au contenu principal
        </a>
        {children}
      </body>
    </html>
  );
}
