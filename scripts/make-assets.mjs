#!/usr/bin/env node
// Brand art. The owner's files are in place since 16 Dec 2026 (run with --from); without --from the old drawn placeholder is
// written instead:
//   node scripts/make-assets.mjs
//     writes public/brand/stockledger-{mark,logo,banner}.webp, src/app/icon.png, apple-icon.png, favicon.ico and public/og.jpg,
//     and prints OG_V for src/lib/seo.ts (the share image's sha256, first 8 hex).
//   node scripts/make-assets.mjs --from "<folder with logo.png (mark, transparent), logo-tile.(png|jpg), banner.(png|jpg)>"
//     uses the owner's files instead (converted to .webp, never edited), then builds the same set from them.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const p = (x) => fileURLToPath(new URL(`../${x}`, import.meta.url));
mkdirSync(p("public/brand"), { recursive: true });
const INK = "#131e2e";
const NAVY = "#1e293c";
const BLUE = "#3b82f6";
const PAGE = "#f8fbff";

const markSvg = (stroke, accent, size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32" fill="none">
  <circle cx="16" cy="16" r="14" stroke="${stroke}" stroke-width="2.4"/>
  <path d="M8.5 11.5h15" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M8.5 16.5h5l2.5-3 2.5 3h5" stroke="${accent}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M8.5 21.5h10" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/>
</svg>`;
const tileSvg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
  <defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#324157"/><stop offset="1" stop-color="${NAVY}"/></linearGradient></defs>
  <rect width="100" height="100" rx="22" fill="url(#g)"/>
  <g fill="none" transform="translate(14 14) scale(2.25)">${markSvg("#ffffff", "#90baff", 32).replace(/<\/?svg[^>]*>/g, "")}</g>
</svg>`;

const fromIdx = process.argv.indexOf("--from");
if (fromIdx > 0) {
  const src = process.argv[fromIdx + 1];
  const find = (base) => ["png", "jpg", "jpeg", "webp"].map((e) => `${src}/${base}.${e}`).find((f) => existsSync(f));
  const mark = find("logo");
  const tile = find("logo-tile");
  const banner = find("banner");
  if (!mark || !tile || !banner) throw new Error("expected logo.*, logo-tile.* and banner.* in the folder");
  await sharp(mark).ensureAlpha().trim({ threshold: 1 }).resize({ height: 1024 }).webp({ quality: 92, alphaQuality: 100 }).toFile(p("public/brand/stockledger-mark.webp"));
  await sharp(tile).resize(1024, 1024, { fit: "cover" }).webp({ quality: 90 }).toFile(p("public/brand/stockledger-logo.webp"));
  await sharp(banner).resize(2400).webp({ quality: 86 }).toFile(p("public/brand/stockledger-banner.webp"));
  console.log("brand .webp written from the owner's files");
} else {
  await sharp(Buffer.from(markSvg(INK, BLUE, 1024))).webp({ quality: 92, alphaQuality: 100 }).toFile(p("public/brand/stockledger-mark.webp"));
  await sharp(Buffer.from(tileSvg(1024))).webp({ quality: 92 }).toFile(p("public/brand/stockledger-logo.webp"));
  const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="500">
    <rect width="1500" height="500" fill="${PAGE}"/>
    <g stroke="#e6e6e6" stroke-dasharray="6 6">${Array.from({ length: 9 }, (_, i) => `<line x1="0" x2="1500" y1="${50 + i * 50}" y2="${50 + i * 50}"/>`).join("")}</g>
    <g fill="none" transform="translate(470 190) scale(3.75)">${markSvg(INK, BLUE, 32).replace(/<\/?svg[^>]*>/g, "")}</g>
    <text x="610" y="282" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="96" font-weight="500" letter-spacing="-4" fill="${INK}">stockledger</text>
  </svg>`;
  await sharp(Buffer.from(banner)).webp({ quality: 90 }).toFile(p("public/brand/stockledger-banner.webp"));
}

// Icons: the drawn tile, or with the owner's files the ring mark on a white square (the square avatar has wide margins, so at
// 16 px its ring would shrink to a blur; the white field keeps the black ring readable on dark browser tabs).
const iconFrom = async (size, pad) => {
  if (fromIdx < 0) return sharp(readFileSync(p("public/brand/stockledger-logo.webp"))).resize(size, size, { kernel: "lanczos3" }).ensureAlpha().png().toBuffer();
  const inner = size - 2 * pad;
  const m = await sharp(readFileSync(p("public/brand/stockledger-mark.webp"))).resize(inner, inner, { fit: "contain", background: "#ffffff00", kernel: "lanczos3" }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: "#ffffff" } }).composite([{ input: m, left: pad, top: pad }]).png().toBuffer();
};
writeFileSync(p("src/app/icon.png"), await iconFrom(192, 12));
writeFileSync(p("src/app/apple-icon.png"), await iconFrom(180, 18));

// favicon.ico with 16, 32 and 48 px PNG images.
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => iconFrom(s, s >= 48 ? 2 : 1)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s, o);
  head.writeUInt8(s, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, ...pngs]));

// Share image 1200x630: the light dashboard field, the mark and wordmark, one line of what it is. No numbers.
const mark = await sharp(readFileSync(p("public/brand/stockledger-mark.webp"))).resize({ height: 120 }).png().toBuffer();
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <rect width="1200" height="630" fill="${PAGE}"/>
  <g stroke="#e6e6e6" stroke-dasharray="6 6">${Array.from({ length: 11 }, (_, i) => `<line x1="0" x2="1200" y1="${45 + i * 55}" y2="${45 + i * 55}"/>`).join("")}</g>
  <rect x="0" y="560" width="1200" height="70" fill="#ffffff"/>
  <line x1="0" x2="1200" y1="560" y2="560" stroke="#dae2f0"/>
  <text x="256" y="292" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="96" font-weight="500" letter-spacing="-4" fill="${INK}">stockledger</text>
  <text x="120" y="400" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="40" font-weight="300" fill="#324157">Stock token supply on Robinhood Chain,</text>
  <text x="120" y="452" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="40" font-weight="300" fill="#324157">minted and burned, day by day.</text>
  <text x="120" y="604" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="22" fill="#5a6f8f">Read from the chain · rebuild any day in your browser · stockledger.xyz</text>
</svg>`;
await sharp(Buffer.from(og)).composite([{ input: mark, left: 120, top: 196 }]).jpeg({ quality: 88 }).toFile(p("public/og.jpg"));
const v = createHash("sha256").update(readFileSync(p("public/og.jpg"))).digest("hex").slice(0, 8);
console.log(`assets written; OG_V = "${v}"`);
