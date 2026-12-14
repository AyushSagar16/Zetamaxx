import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Providers } from "@/components/Providers";
import { ACCOUNT_HINT_SCRIPT } from "@/lib/accountHint";
import { clerkAppearance } from "@/lib/clerkAppearance";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Zetamaxx",
  description: "Timed arithmetic drills with progress tracking.",
};

// The game's page (`/`) keeps the footer out of sight, and must do so from the first paint:
// the game says so itself once it is running (components/Game.tsx), which is too late for the
// page as the server sent it.
const GAME_PAGE_SCRIPT = `if(location.pathname==="/")document.documentElement.dataset.game="";`;

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script below marks <html> before React takes over, so React is told to leave its
    // attributes as it finds them.
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Before the first paint: who was last signed in here, so the header's placeholder is
            already the size of what will replace it (lib/accountHint.ts), and whether this is
            the game's page. */}
        <script dangerouslySetInnerHTML={{ __html: `${ACCOUNT_HINT_SCRIPT};${GAME_PAGE_SCRIPT}` }} />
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
