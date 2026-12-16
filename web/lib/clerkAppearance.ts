// Makes Clerk's components match the app: near-monochrome, 1px borders, no shadows. Everything
// here is the app's own variables (globals.css), so Clerk's windows change with the theme;
// Clerk derives its shades from them with `color-mix`.
const BORDER = "1px solid var(--border)";
const MENU_ROW = { padding: "10px 16px", gap: "12px" };
// Same width as the avatar above the rows, so the labels line up with the name.
const MENU_ICON = { flex: "0 0 36px" };

export const clerkAppearance = {
  variables: {
    colorPrimary: "var(--text)",
    colorPrimaryForeground: "var(--surface)",
    colorForeground: "var(--text)",
    colorMutedForeground: "var(--muted)",
    colorBackground: "var(--surface)",
    colorInput: "var(--surface)",
    colorInputForeground: "var(--text)",
    // Clerk draws borders and hover fills as a small part of these two, so they are the text
    // colour (near black in the light, near white in the dark), not the app's border grey,
    // which would make every outline nearly invisible.
    colorBorder: "var(--text)",
    colorNeutral: "var(--text)",
    colorDanger: "var(--danger)",
    borderRadius: "10px",
    fontFamily: "var(--font-inter), ui-sans-serif, system-ui, sans-serif",
  },
  elements: {
    // Sign-in, sign-up and the account window.
    cardBox: { boxShadow: "none", border: BORDER, borderRadius: "12px" },
    card: { boxShadow: "none" },
    // Clerk's default badge is nearly invisible with a black primary colour.
    badge: { color: "var(--muted)", border: BORDER, boxShadow: "none" },

    // The menu under the avatar in the header: a compact bordered card.
    userButtonPopoverCard: { width: "264px", boxShadow: "none", border: BORDER, borderRadius: "12px" },
    userButtonPopoverMain: { boxShadow: "none", borderRadius: 0 },
    userPreview: { padding: "14px 16px", gap: "12px" },
    userPreviewAvatarBox: { width: "36px", height: "36px" },
    userButtonPopoverActions: { borderTopColor: "var(--border)" },
    // Clerk's own rows (account, sign out) and ours (profile) are separate elements; style both alike.
    userButtonPopoverActionButton: MENU_ROW,
    userButtonPopoverCustomItemButton: MENU_ROW,
    userButtonPopoverActionButtonIconBox: MENU_ICON,
    userButtonPopoverCustomItemButtonIconBox: MENU_ICON,
    userButtonPopoverFooter: { borderTop: BORDER, background: "var(--bg)" },
  },
};

/**
 * The header's account button: avatar, username and a chevron, so it reads as a menu.
 * Clerk renders only the avatar inside its button, so the other two are drawn with
 * pseudo-elements. Usernames are [a-z0-9_] only, which is safe inside a CSS string.
 */
export function accountButtonAppearance(username: string | undefined) {
  return {
    elements: {
      userButtonTrigger: {
        gap: "8px",
        // 28px avatar with 8px around it on the top, left and bottom; a little more past the chevron.
        height: "44px",
        padding: "0 10px 0 8px",
        borderRadius: "8px",
        background: "transparent",
        color: "var(--text)",
        fontSize: "14px",
        fontWeight: 500,
        // No outline at rest; a faint fill shows it is a button on hover and while the menu is open.
        "&:hover, &[aria-expanded='true']": { background: "color-mix(in oklab, var(--text) 6%, transparent)" },
        "&::before": username
          ? {
              content: `"${username}"`,
              order: 1,
              // No wider than the header has room for (globals.css): a long name is cut short.
              maxWidth: "var(--account-name-room)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }
          : { content: "none" },
        "&::after": {
          content: '""',
          order: 2,
          width: "6px",
          height: "6px",
          marginTop: "-3px",
          borderRight: "1.5px solid var(--muted)",
          borderBottom: "1.5px solid var(--muted)",
          transform: "rotate(45deg)",
        },
      },
    },
  };
}

