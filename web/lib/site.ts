// What every page tells a chat about the site, beside its own title and description. A page
// that sets `openGraph` replaces the root layout's whole, so it spreads this in. There is no
// site name here on purpose: Discord and Slack print it over the title, which already says
// "Zetamaxx".
export const SITE_CARD = { type: "website" } as const;
