// Light or dark. The choice is the device's until the player presses the switch in the header
// (components/ThemeToggle.tsx); from then on it is theirs, kept in localStorage. It is a matter
// of looks only, never sent to the server.
//
// The theme is the `data-theme` attribute on <html>, which the dark palette in app/globals.css
// hangs on. The script below runs in <head> before the first paint, so a page never shows in
// the wrong one first; without it (no script) the page is light.

export type Theme = "light" | "dark";

export const THEME_KEY = "zetamaxx.theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

/** The same reading as `readTheme` in components/ThemeToggle.tsx, as a script for <head>. */
export const THEME_SCRIPT = `(function(){var t=null;try{t=localStorage.getItem(${JSON.stringify(THEME_KEY)})}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia(${JSON.stringify(DARK_QUERY)}).matches?"dark":"light";document.documentElement.dataset.theme=t})()`;
