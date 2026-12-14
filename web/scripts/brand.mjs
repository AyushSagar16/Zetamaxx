// Draws the pictures that are made from the mark: the card a chat shows for a link to the site
// (app/opengraph-image.png), the home-screen icon (app/apple-icon.png) and app/favicon.ico.
// Run it after changing the mark, the colours or the card's words: `node scripts/brand.mjs`
// in web/. It needs Playwright's WebKit (`npx playwright install webkit`) and the network,
// for the font. The mark itself is also in components/Logo.tsx and app/icon.svg.
import { writeFile } from "node:fs/promises";
import { webkit } from "@playwright/test";

const ACCENT = "#3e6bbd";
// The mark: a z inside a clock's ring with 72% of its time left; the spent part is faint.
const mark = (size, colour = ACCENT) =>
  `<svg width="${size}" height="${size}" viewBox="2 2 28 28" fill="none" stroke="${colour}" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="16" cy="16" r="12.4" stroke-width="3.2" stroke-opacity=".25"/>
    <circle cx="16" cy="16" r="12.4" stroke-width="3.2" pathLength="100" stroke-dasharray="72 100" transform="rotate(-90 16 16)"/>
    <path d="M11.6 11.6h8.8l-8.8 8.8h8.8" stroke-width="2.7"/>
  </svg>`;

const page = (body, css = "") => `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=block">
<style>*{box-sizing:border-box;margin:0}html,body{height:100%}svg{display:block}${css}</style>${body}`;

// The card: the mark, the name, what the site is, and one problem half answered.
const card = page(
  `<main>
    ${mark(336)}
    <div>
      <h1>zetamaxx</h1>
      <p>Mental math against the clock.</p>
      <div class="problem">48 × 7 =<span class="answer">33<i></i></span></div>
    </div>
  </main>`,
  `body{background:#fafafa;color:#111;font-family:Inter,sans-serif}
   main{height:100%;display:flex;align-items:center;gap:76px;padding:0 100px}
   h1{font-size:112px;font-weight:600;letter-spacing:-0.04em;line-height:1;margin-top:-8px}
   p{font-size:35px;color:#6b6b6b;letter-spacing:-0.01em;margin-top:22px}
   .problem{display:flex;align-items:center;gap:22px;margin-top:52px;font-size:46px;font-weight:500;font-variant-numeric:tabular-nums}
   .answer{display:flex;align-items:center;width:190px;height:84px;padding:0 24px;background:#fff;border:2px solid #e5e5e5;border-radius:12px}
   .answer i{width:4px;height:48px;margin-left:5px;border-radius:2px;background:${ACCENT}}`,
);

// The icon: the mark in white on the accent, to the edges (the phone rounds the corners).
const icon = page(`<main>${mark("62%", "#fff")}</main>`, `main{height:100%;display:grid;place-items:center;background:${ACCENT}}`);
// The favicon: the mark on a white disc, so that it shows on a dark tab too. The disc reaches
// the edges and the ring sits just inside it (app/icon.svg is the same drawing).
const favicon = page(
  `<main>${mark("100%")}</main>`,
  `html,body{background:transparent}main{height:100%;padding:3.125%;border-radius:50%;background:#fff}`,
);

const browser = await webkit.launch();

async function shoot(html, width, height, omitBackground = false) {
  const tab = await browser.newPage({ viewport: { width, height } });
  await tab.setContent(html, { waitUntil: "networkidle" });
  await tab.evaluate(() => document.fonts.ready);
  const png = await tab.screenshot({ omitBackground });
  await tab.close();
  return png;
}

// An .ico file is a list of PNGs behind a small table of where each one starts.
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...pngs.map((entry) => entry.png)]);
}

await writeFile("app/opengraph-image.png", await shoot(card, 1200, 630));
await writeFile("app/apple-icon.png", await shoot(icon, 180, 180));
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map(async (size) => ({ size, png: await shoot(favicon, size, size, true) })));
await writeFile("app/favicon.ico", ico(pngs));

await browser.close();
