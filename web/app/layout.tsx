import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Providers } from "@/components/Providers";
import { ACCOUNT_HINT_SCRIPT } from "@/lib/accountHint";
import { clerkAppearance } from "@/lib/clerkAppearance";
import { SITE_CARD } from "@/lib/site";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

const DESCRIPTION = "A two-minute mental math drill. Solve as many problems as you can, beat your record and see how your friends did.";

// What a chat shows for a link to the site: the title and description here, over the picture in
// app/opengraph-image.png (drawn by scripts/brand.mjs). A chat app fetches that picture itself,
// so its address must be a full one: `metadataBase` is where the site lives.
export const metadata: Metadata = {
  metadataBase: new URL("https://zetamaxx.arnavm.com"),
  title: "Zetamaxx",
  description: DESCRIPTION,
  openGraph: { ...SITE_CARD, title: "Zetamaxx", description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
};

// The game's page (`/`) keeps the footer out of sight, and must do so from the first paint:
// the game says so itself once it is running (components/Game.tsx), which is too late for the
// page as the server sent it.
// The same goes for classic mode there (`data-classic`, from the choice in lib/prefs.ts), which
// keeps that page light in the dark theme: set late, the page would show dark first.
const GAME_PAGE_SCRIPT = `if(location.pathname==="/"){document.documentElement.dataset.game="";try{if(localStorage.getItem("zetamaxx.classic")==="1")document.documentElement.dataset.classic=""}catch(e){}}`;

// The theme colour is the accent (`--accent` in globals.css): Discord draws the stripe down the
// side of a link's embed in it. A phone's browser may tint its own bars with it as well.
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#3e6bbd" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script below marks <html> before React takes over, so React is told to leave its
    // attributes as it finds them.
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Before the first paint: who was last signed in here, so the header's placeholder is
            already the size of what will replace it (lib/accountHint.ts), whether this is
            the game's page, and light or dark (lib/theme.ts). */}
        <script dangerouslySetInnerHTML={{ __html: `${THEME_SCRIPT};${ACCOUNT_HINT_SCRIPT};${GAME_PAGE_SCRIPT}` }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ClerkProvider appearance={clerkAppearance} signInUrl="/sign-in" signUpUrl="/sign-up">
          <Providers>
            <Header />
            {children}
            <Footer />
          </Providers>
        </ClerkProvider>
      </body>
    </html>
  );
}
