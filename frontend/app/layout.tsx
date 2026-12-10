import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Noto_Sans_Sinhala, Noto_Sans_Tamil, Playfair_Display } from "next/font/google";
import "./globals.css";
import "./dark-theme.css";
import "./glass-theme.css";
import "./motion.css";
import "./premium.css";
import "./glass-motion.css";
import "./readability.css";
import "./palette.css";
import { LanguageProvider } from "../src/lib/i18n";
import SiteFrame from "../src/components/SiteFrame";
import AppShell from "../src/components/AppShell";
import Spotlight from "../src/components/Spotlight";
import FloatingShapes from "../src/components/FloatingShapes";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Headings (English); Sinhala and Tamil headings fall back to the Noto fonts
const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const notoSinhala = Noto_Sans_Sinhala({
  variable: "--font-sinhala",
  subsets: ["sinhala"],
});

const notoTamil = Noto_Sans_Tamil({
  variable: "--font-tamil",
  subsets: ["tamil"],
});

export const metadata: Metadata = {
  title: "Lanka Women E-Market | ලංකා කාන්තා ඊ-වෙළඳපොළ",
  description:
    "Shop authentic handicrafts, agri-products and textiles directly from women entrepreneurs across Sri Lanka.",
  applicationName: "Lanka Women E-Market",
  appleWebApp: { capable: true, title: "Women E-Market", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

// Phone browser colour, full-screen (notch) support and installable-app details
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#7a3e1d" },
    { media: "(prefers-color-scheme: dark)", color: "#1c130e" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} ${notoSinhala.variable} ${notoTamil.variable} ${playfair.variable} h-full antialiased w-full max-w-full overflow-x-clip`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var d=document.documentElement,l=localStorage;var s=l.getItem('lw-theme'),p=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;if(s==='dark'||(!s&&p)){d.setAttribute('data-theme','dark');d.classList.add('dark');}else{d.removeAttribute('data-theme');d.classList.remove('dark');}var a=l.getItem('lw-accent');if(/^(ocean|forest|royal|slate)$/.test(a)){d.setAttribute('data-accent',a);}else{d.removeAttribute('data-accent');}var pt=l.getItem('lw-pattern');if(/^(dots|lattice|waves)$/.test(pt)){d.setAttribute('data-pattern',pt);}else{d.removeAttribute('data-pattern');}var ts=l.getItem('lw-text-size');if(ts==='lg'||ts==='xl'){d.setAttribute('data-text-size',ts);}if(l.getItem('lw-contrast')==='high'){d.setAttribute('data-contrast','high');}}catch(e){}`,
          }}
        />
      </head>
      {/* Browser extensions (e.g. converters, translators) add attributes to <body>; don't treat that as a hydration error */}
      <body className="bg-mesh relative isolate flex min-h-full flex-col text-ink w-full max-w-full overflow-x-clip" suppressHydrationWarning>
        <div id="page-pattern-layer" aria-hidden="true" />
        <FloatingShapes />
        <LanguageProvider>
          <SiteFrame>{children}</SiteFrame>
          <AppShell />
          <Spotlight />
        </LanguageProvider>
      </body>
    </html>
  );
}
