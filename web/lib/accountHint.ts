// What the header remembers about who was last signed in on this browser: their username and how
// wide their account button was. Clerk takes most of a second to say who is signed in; until it
// does, the header draws a placeholder of exactly that size (with the name already on it), so
// the settings button beside it does not move when the real button arrives. Nothing remembered
// means a guest, and the placeholder is the size of "Sign in".
//
// It is a hint about layout, never about access: the session is still Clerk's to confirm.
//
// Three things read it: the script below, which runs in <head> before the first paint and puts
// the hint on <html> (data-account, --account-width, --account-name); the rules under "account
// placeholder" in app/globals.css, which size the placeholder from those; and the header, which
// keeps the hint up to date and on a phone drops the site's name for it (components/Header.tsx).

const KEY = "zetamaxx.account";
// What a username may be made of. It is written into a CSS string, so nothing else is let through.
const USERNAME = /^[a-z0-9_-]{1,64}$/i;
const MAX_WIDTH = 400;

function onPage(username: string | null, width = 0): void {
  const root = document.documentElement;
  if (username === null) {
    root.removeAttribute("data-account");
    root.style.removeProperty("--account-width");
    root.style.removeProperty("--account-name");
    return;
  }
  root.setAttribute("data-account", "");
  root.style.setProperty("--account-width", `${width}px`);
  root.style.setProperty("--account-name", `"${username}"`);
}

/** Called once the real account button is on screen: remember it for the next visit. */
export function rememberAccount(username: string, width: number): void {
  if (!USERNAME.test(username) || !(width > 0 && width < MAX_WIDTH)) return;
  const rounded = Math.round(width * 100) / 100;
  onPage(username, rounded);
  try {
    localStorage.setItem(KEY, JSON.stringify({ username, width: rounded }));
  } catch {
    // Storage is off or full: the next visit starts from the guest size.
  }
}

/** Called when Clerk says nobody is signed in: a sign-out here, or a session that ended elsewhere. */
export function forgetAccount(): void {
  onPage(null);
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored, then.
  }
}

/** The same reading as `rememberAccount` writes, as a script for <head>: it runs while the page
 *  is parsed, so the placeholder is the right size in the very first paint. */
export const ACCOUNT_HINT_SCRIPT = `(function(){try{var h=JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}));if(h&&${USERNAME}.test(h.username)&&h.width>0&&h.width<${MAX_WIDTH}){var r=document.documentElement;r.setAttribute("data-account","");r.style.setProperty("--account-width",h.width+"px");r.style.setProperty("--account-name",'"'+h.username+'"')}}catch(e){}})()`;
