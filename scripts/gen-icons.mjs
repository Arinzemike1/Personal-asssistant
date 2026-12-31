// Renders the app icons from SVG. Run with: node scripts/gen-icons.mjs
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";

const BELL =
  "M256 128c-57 0-98 43-98 101v58l-27 43c-6 10 1 22 12 22h226c11 0 18-12 12-22l-27-43v-58c0-58-41-101-98-101z";
const CLAPPER = "M222 368a34 34 0 0 0 68 0z";
const SPARK =
  "M372 92c4 26 13 35 39 39-26 4-35 13-39 39-4-26-13-35-39-39 26-4 35-13 39-39z";
const SPARK_SM = "M140 150c2 14 7 19 21 21-14 2-19 7-21 21-2-14-7-19-21-21 14-2 19-7 21-21z";

const defs = `<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#9579F2"/><stop offset="1" stop-color="#6544D4"/>
  </linearGradient>
  <radialGradient id="glow" cx="0.3" cy="0.2" r="0.8">
    <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </radialGradient>
</defs>`;

function glyph(scale = 1) {
  const t = `translate(${256 - 256 * scale} ${256 - 256 * scale}) scale(${scale})`;
  return `<g transform="${t}">
    <path d="${BELL}" fill="#fff"/>
    <path d="${CLAPPER}" fill="#fff"/>
    <path d="${SPARK}" fill="#E7DEFF"/>
    <path d="${SPARK_SM}" fill="#E7DEFF" opacity=".85"/>
  </g>`;
}

const svg = ({ radius = 0, scale = 1 }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}
  <rect width="512" height="512" rx="${radius}" fill="url(#bg)"/>
  <rect width="512" height="512" rx="${radius}" fill="url(#glow)"/>
  ${glyph(scale)}
</svg>`;

const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <path d="${BELL}" fill="#fff"/><path d="${CLAPPER}" fill="#fff"/><path d="${SPARK}" fill="#fff"/>
</svg>`;

await mkdir("public/icons", { recursive: true });
const out = [
  ["public/icons/icon-192.png", svg({ radius: 112, scale: 0.92 }), 192],
  ["public/icons/icon-512.png", svg({ radius: 112, scale: 0.92 }), 512],
  ["public/icons/maskable-512.png", svg({ scale: 0.72 }), 512],
  ["public/icons/apple-touch-icon.png", svg({ scale: 0.8 }), 180],
  ["public/icons/badge-96.png", badge, 96],
];
for (const [file, src, size] of out) {
  await sharp(Buffer.from(src)).resize(size, size).png().toFile(file);
}
await writeFile("app/icon.svg", svg({ radius: 112, scale: 0.92 }));
console.log("icons written");
