// Features that are built but switched off in the web app. Set one to `true` to bring it back.
// These only control what the UI shows; the API still supports all of them.

/** Friends: the friends page of a player's own profile (and its tab) and the friend button on other profiles. */
export const FRIENDS = true as boolean;

/** Groups and invite links: the groups page of a player's own profile (and its tab) and the page
 *  an invite link opens (404 while off). */
export const GROUPS = true as boolean;

/** Custom (unranked) games: the settings button in the header and the window it opens. While off, every game is the standard one. */
export const CUSTOM_MODE = true as boolean;
