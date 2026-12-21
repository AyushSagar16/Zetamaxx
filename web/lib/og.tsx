// The link cards that are drawn on request: a player's (app/u/[username]/opengraph-image.tsx)
// a group invite's (app/join/[code]/opengraph-image.tsx), a Versus game's
// (app/challenge/[code]/opengraph-image.tsx) and a saved game's
// (app/results/[gameId]/opengraph-image.tsx). The site's own card is a picture
// made ahead of time (app/opengraph-image.png, scripts/brand.mjs); these follow its look.
//
// `ImageResponse` lays out a small part of CSS: every element with more than one child must be
// a flex container, and the only fonts are the ones handed to it (assets/fonts).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";
import { ImageResponse } from "next/og";

export const CARD_SIZE = { width: 1200, height: 630 };

// The palette of globals.css, which a card cannot read.
const BG = "#fafafa";
const SURFACE = "#ffffff";
const TEXT = "#111111";
const MUTED = "#6b6b6b";
const BORDER = "#e5e5e5";
export const ACCENT = "#3e6bbd";
const TINT = "#e7edf7"; // the accent, faint

const API_URL = process.env.API_URL ?? "http://localhost:8000";

/** What the API says, as a signed-out visitor would be told it; null when it says no, or nothing
 *  in time. */
export async function apiGet<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${API_URL}/api${path}`, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

/** The most a picture may weigh: one this heavy is not an avatar. */
const PICTURE_LIMIT = 4 * 1024 * 1024;

/** A picture from somewhere else, as a `data:` address the card can draw without fetching
 *  anything itself; null when it cannot be had quickly, is too heavy or is of a kind the card
 *  cannot draw. Only `https` addresses are fetched: this runs on the server, with an address
 *  that came out of the database. */
export async function picture(address: string | null): Promise<string | null> {
  if (!address) return null;
  try {
    const url = new URL(address);
    if (url.protocol !== "https:") return null;
    // Clerk's pictures can be asked for at a size; the badge is 144px, drawn at up to twice that.
    if (url.hostname === "img.clerk.com") url.searchParams.set("width", "288");
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), headers: { Accept: "image/png,image/jpeg" } });
    const type = response.headers.get("content-type")?.split(";")[0] ?? "";
    if (!response.ok || !["image/png", "image/jpeg"].includes(type)) return null;
    if (Number(response.headers.get("content-length") ?? 0) > PICTURE_LIMIT) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length > PICTURE_LIMIT ? null : `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

const FONTS = [
  ["Inter-Regular.ttf", 400],
  ["Inter-Medium.ttf", 500],
  ["Inter-SemiBold.ttf", 600],
] as const;

let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 500 | 600; style: "normal" }[]> | undefined;

function loadFonts() {
  fonts ??= Promise.all(
    FONTS.map(async ([file, weight]) => ({
      name: "Inter",
      data: await readFile(join(process.cwd(), "assets/fonts", file)),
      weight,
      style: "normal" as const,
    })),
  ).catch((error) => {
    // Not kept: the next card tries again.
    fonts = undefined;
    throw error;
  });
  return fonts;
}

/** The mark (components/Logo.tsx). The ring is 77.9 long, of which 72% is left. */
function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="2 2 28 28" fill="none" stroke={ACCENT} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="16" cy="16" r="12.4" strokeWidth="3.2" strokeOpacity=".25" />
      <circle cx="16" cy="16" r="12.4" strokeWidth="3.2" strokeDasharray="56.1 77.9" transform="rotate(-90 16 16)" />
      <path d="M11.6 11.6h8.8l-8.8 8.8h8.8" strokeWidth="2.7" />
    </svg>
  );
}

/** A name set as large as its length allows in the left column: on one line up to 18
 *  characters, and on two after that (a group's name may be 40 long). */
function nameSize(name: string): number {
  return name.length <= 9 ? 84 : name.length <= 13 ? 64 : name.length <= 18 ? 48 : 44;
}

/** The small pictures beside a figure's label, in the accent. The crown and the flame are the
 *  app's own (components/BestBadge.tsx, components/ui/icons.tsx); the others are drawn to
 *  sit with them: solid, round-cornered, on a 16-unit square. */
const ICONS = {
  crown: (
    <>
      <path d="M1.9 4.6a.6.6 0 0 1 .98-.46L5.4 6.2l2.1-3.3a.6.6 0 0 1 1 0l2.1 3.3 2.52-2.06a.6.6 0 0 1 .98.56l-1.1 6.3a.6.6 0 0 1-.6.5H3.6a.6.6 0 0 1-.6-.5L1.9 4.7Z" />
      <rect x="3" y="12.6" width="10" height="1.4" rx=".7" />
    </>
  ),
  flame: (
    <path
      transform="scale(1.3333)"
      d="M6.3.6c.3 1.9-.5 2.9-1.5 3.9C3.7 5.6 2.5 6.7 2.5 8.3A3.5 3.5 0 0 0 6 11.7a3.5 3.5 0 0 0 3.5-3.5c0-1.2-.5-2.2-1.1-3-.2.7-.6 1.2-1.1 1.5C7.6 4.6 7.4 2.3 6.3.6Z"
    />
  ),
  // Three bars of a chart.
  bars: (
    <>
      <rect x="1.8" y="8" width="3.4" height="6.2" rx="1" />
      <rect x="6.3" y="2.6" width="3.4" height="11.6" rx="1" />
      <rect x="10.8" y="5.6" width="3.4" height="8.6" rx="1" />
    </>
  ),
  // Two people, the nearer one in front.
  people: (
    <>
      <circle cx="5.9" cy="5" r="2.7" />
      <path d="M.9 13.4c0-2.7 2.2-4.5 5-4.5s5 1.8 5 4.5a.7.7 0 0 1-.7.7H1.6a.7.7 0 0 1-.7-.7Z" />
      <circle cx="11.7" cy="5.7" r="2.1" />
      <path d="M12.3 14.1h2.3a.7.7 0 0 0 .7-.7c0-2.2-1.5-3.8-3.6-4.1a5.9 5.9 0 0 1 .9 4.1c0 .25-.1.5-.3.7Z" />
    </>
  ),
  person: (
    <>
      <circle cx="8" cy="5.2" r="3" />
      <path d="M2.4 13.6c0-3 2.5-4.9 5.6-4.9s5.6 1.9 5.6 4.9a.7.7 0 0 1-.7.7H3.1a.7.7 0 0 1-.7-.7Z" />
    </>
  ),
  // A clock's face with its hands cut out of it.
  clock: (
    <>
      <circle cx="8" cy="8" r="6.4" />
      <path d="M8 4.4V8l2.5 1.7" fill="none" stroke={BG} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  bolt: <path d="M9.6 1.4 3.4 8.9h3.9l-.9 5.7 6.2-7.5H8.7l.9-5.7Z" stroke={ACCENT} strokeWidth="1" strokeLinejoin="round" />,
  // A line going up, for the scores over time.
  trend: <path d="M1.7 11.6 5.6 7.2l2.8 2.6 5.2-6.1" fill="none" stroke={ACCENT} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />,
};

function Icon({ name, size }: { name: keyof typeof ICONS; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill={ACCENT}>
      {ICONS[name]}
    </svg>
  );
}

export type Figure = { icon: keyof typeof ICONS; label: string; value: string };

type Subject = {
  /** What stands for the subject: a `RoundBadge` or a `LetterBadge`. */
  badge: ReactNode;
  /** A grey line over the name, when the name alone does not say what the card is. */
  lead?: string;
  name: string;
  /** A grey line under the name. */
  note?: string;
  /** The lines on the right: a small picture, a label and its figure. */
  figures: Figure[];
  /** Scores in the order played, drawn as a line over the figures when there are two or more. */
  scores?: number[];
  /** One game's score, set large over the figures. */
  score?: number;
};

const CHART = { width: 488, height: 112 };

/** The scores as a line, like the profile's progress chart: the accent, a faint fill under it
 *  and a dot on the latest. */
function ScoreLine({ scores }: { scores: number[] }) {
  const { width, height } = CHART;
  const low = Math.min(...scores);
  const span = Math.max(...scores) - low;
  // Room is kept for the line's own thickness and for the dot at its end. Scores that are all
  // the same make a level line half way up.
  const level = (score: number) => (span === 0 ? 0.5 : (score - low) / span);
  const points = scores.map((score, i) => [10 + (i * (width - 20)) / (scores.length - 1), height - 10 - level(score) * (height - 24)]);
  const line = points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  const [endX, endY] = points[points.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <path d={`${line}L${endX} ${height}L10 ${height}Z`} fill={ACCENT} fillOpacity=".09" />
      <path d={line} fill="none" stroke={ACCENT} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={endX} cy={endY} r="8" fill={ACCENT} stroke={BG} strokeWidth="4" />
    </svg>
  );
}

/** The site's mark and name, at the top left of a card. */
function SiteName() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <Mark size={52} />
      <div style={{ fontSize: 36, fontWeight: 600, letterSpacing: "-0.03em" }}>zetamaxx</div>
    </div>
  );
}

/** A card about a player, a group or a game. On the left the site's mark and name over the subject's
 *  badge and name; on the right the figures, a line to each with a rule between them as in
 *  the app's lists, under the line of scores when there is one. They lie on the page itself,
 *  in no box. The type is large because a chat may show the
 *  card 300px wide, and the foot of the card is left clear: X lays the link's title over the
 *  bottom left corner. */
export async function subjectCard({ badge, lead, name, note, figures, scores = [], score }: Subject) {
  const charted = scores.length >= 2;
  return render(
    <div style={{ display: "flex", gap: 48, width: "100%", height: "100%", padding: "56px 72px 88px" }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, minWidth: 0 }}>
        <SiteName />
        <div style={{ display: "flex", flexDirection: "column" }}>
          {badge}
          {lead && <div style={{ fontSize: 33, color: MUTED, marginTop: 26 }}>{lead}</div>}
          <div
            style={{
              display: "block",
              marginTop: lead ? 2 : 24,
              fontSize: nameSize(name),
              fontWeight: 600,
              letterSpacing: "-0.035em",
              lineHeight: 1.15,
              overflow: "hidden",
              textOverflow: "ellipsis",
              wordBreak: "break-word",
              lineClamp: name.length <= 18 ? 1 : 2,
            }}
          >
            {name}
          </div>
          {note && <div style={{ fontSize: 33, color: MUTED, marginTop: 4 }}>{note}</div>}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignSelf: "flex-end",
          width: 488,
        }}
      >
        {charted && (
          <div style={{ display: "flex", flexDirection: "column", paddingBottom: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
              <Icon name="trend" size={30} />
              <div style={{ fontSize: 29, color: MUTED }}>{`Last ${scores.length} ranked games`}</div>
            </div>
            <ScoreLine scores={scores} />
          </div>
        )}
        {score !== undefined && (
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", paddingBottom: 24 }}>
            {/* Raised by hand: `baseline` here lines up the boxes' feet, not the letters'. */}
            <div style={{ fontSize: 34, color: MUTED, position: "relative", top: -20 }}>Score</div>
            <div style={{ fontSize: 208, fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1 }}>{`${score}`}</div>
          </div>
        )}
        {figures.map(({ icon, label, value }, i) => (
          <div
            key={label}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              height: charted ? 84 : 104,
              borderTop: charted || score !== undefined || i > 0 ? `2px solid ${BORDER}` : "none",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <Icon name={icon} size={34} />
              <div style={{ fontSize: 34, color: MUTED }}>{label}</div>
            </div>
            <div style={{ fontSize: 46, fontWeight: 600, letterSpacing: "-0.02em" }}>{value}</div>
          </div>
        ))}
      </div>
    </div>,
  );
}

/** The side of a seat on a Versus game's card. */
export const SEAT = 200;

/** A Versus game's card: who is inviting, in words on the left, and on the right the two seats: theirs
 *  taken and the reader's still empty. `name` is null for a host without an account. */
export async function versusCard({ name, seat }: { name: string | null; seat: ReactNode }) {
  const circle = { display: "flex", alignItems: "center", justifyContent: "center", width: SEAT, height: SEAT, borderRadius: SEAT / 2, flexShrink: 0 };
  const title = name ?? "You're invited";
  return render(
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", padding: "56px 72px 120px" }}>
      <SiteName />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 48 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "block",
              fontSize: nameSize(title),
              fontWeight: 600,
              letterSpacing: "-0.035em",
              lineHeight: 1.15,
              overflow: "hidden",
              textOverflow: "ellipsis",
              wordBreak: "break-word",
              lineClamp: title.length <= 18 ? 1 : 2,
            }}
          >
            {title}
          </div>
          <div style={{ fontSize: 44, fontWeight: 500, letterSpacing: "-0.02em", marginTop: 4 }}>{name ? "invited you to Versus" : "to a game of Versus"}</div>
          <div style={{ fontSize: 33, color: MUTED, marginTop: 18 }}>Think you can solve more?</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
          {seat ?? (
            <div style={{ ...circle, background: TINT }}>
              <Icon name="person" size={104} />
            </div>
          )}
          <div style={{ fontSize: 36, color: MUTED }}>vs</div>
          <div style={{ ...circle, border: `4px dashed ${ACCENT}`, color: ACCENT, fontSize: 48, fontWeight: 600 }}>You</div>
        </div>
      </div>
    </div>,
  );
}

/** The card for an address that names nobody (no such player, a dead invite): the site's alone. */
export async function siteCard() {
  return render(
    <div style={{ display: "flex", alignItems: "center", gap: 76, width: "100%", height: "100%", padding: "0 100px" }}>
      <Mark size={336} />
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 112, fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1 }}>zetamaxx</div>
        <div style={{ fontSize: 35, color: MUTED, letterSpacing: "-0.01em", marginTop: 22 }}>Mental math against the clock.</div>
      </div>
    </div>,
  );
}

/** The side of a badge. */
const BADGE = 144;

/** A round badge: the picture, or the initials on their colour when there is none. */
export function RoundBadge({ src, initials, colour, size = BADGE }: { src: string | null; initials: string; colour: string; size?: number }) {
  const circle = { width: size, height: size, borderRadius: size / 2, flexShrink: 0 };
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- drawn into a picture, not a page
    return <img src={src} alt="" width={size} height={size} style={{ ...circle, border: `2px solid ${BORDER}`, objectFit: "cover" }} />;
  }
  return (
    <div style={{ ...circle, display: "flex", alignItems: "center", justifyContent: "center", background: colour, color: SURFACE, fontSize: size * 0.375, fontWeight: 600 }}>
      {initials}
    </div>
  );
}

/** A group's badge, as on its invite page: its first letter on a tile tinted with the accent. */
export function LetterBadge({ letter }: { letter: string }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        width: BADGE,
        height: BADGE,
        borderRadius: 36,
        background: TINT,
        color: ACCENT,
        fontSize: 68,
        fontWeight: 600,
      }}
    >
      {letter}
    </div>
  );
}

async function render(card: ReactNode) {
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: BG, color: TEXT, fontFamily: "Inter" }}>{card}</div>,
    {
      ...CARD_SIZE,
      fonts: await loadFonts(),
      // The figures change as games are played; without this the picture would be kept for a year.
      headers: { "Cache-Control": "public, max-age=600" },
    },
  );
}
