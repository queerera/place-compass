// Draws every picture of the logo that other apps show: browser tabs, home screens and shared links.
// Run it after a change to the logo: npm install && PLAYWRIGHT_CHANNEL=chrome node scripts/build-icons.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const PINE = "#0E4A43";
const DOOR = '<path fill="#FFFFFF" d="M12 92V40A36 36 0 0 1 84 40V92H70V40A22 22 0 0 0 26 40V92Z"/><path fill="#FF8A5C" d="M35 52H61L48 25Z"/><path fill="#FFFFFF" d="M35 52H61L48 92Z"/>';
/** The door is 72 wide and 88 tall. `tall` is how much of the square it fills, `round` the corners. */
const square = (tall, round) => {
  const scale = (tall * 1024) / 88;
  const [x, y] = [512 - 48 * scale, 512 - 48 * scale].map((n) => n.toFixed(1));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="${round}" fill="${PINE}"/><g transform="translate(${x} ${y}) scale(${scale.toFixed(4)})">${DOOR}</g></svg>\n`;
};
// Tabs are tiny, so the door is bigger there. Phones cut their own corners, so app icons go to the edge.
const tab = square(0.78, 220);
const app = square(0.6, 0);
const appRound = square(0.66, 220);

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
const page = await browser.newPage();
const draw = async (html, width, height) => {
  await page.setViewportSize({ width, height });
  await page.setContent(`<style>*{margin:0}svg,img{display:block}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  return page.screenshot({ omitBackground: true });
};
const icon = (svg, size) => draw(svg.replace("<svg ", `<svg width="${size}" height="${size}" `), size, size);

writeFileSync("src/app/icon.svg", tab);
// An .ico file is a short list of sizes, then the pictures.
const sizes = [16, 32, 48];
const pictures = [];
for (const size of sizes) pictures.push(await icon(tab, size));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let start = head.length;
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(size, at);
  head.writeUInt8(size, at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(pictures[i].length, at + 8);
  head.writeUInt32LE(start, at + 12);
  start += pictures[i].length;
});
writeFileSync("src/app/favicon.ico", Buffer.concat([head, ...pictures]));
writeFileSync("src/app/apple-icon.png", await icon(app, 180));
mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/app-192.png", await icon(appRound, 192));
writeFileSync("public/icons/app-512.png", await icon(appRound, 512));
writeFileSync("public/icons/app-cut-512.png", await icon(app, 512));

// The share image. Some apps crop it to a square, so the logo and words stay in the middle.
const font = (weight) => `@font-face{font-family:A;font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(`node_modules/@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-${weight}-normal.woff2`).toString("base64")})}`;
const PINS = [
  ["library-step-free-restroom-accessible", 200, 455, 150], ["cafe-steps", 85, 300, 120], ["park-sometimes", 205, 150, 135],
  ["clinic-step-free-restroom-all-gender", 1000, 455, 150], ["cafe-step-free", 1115, 300, 120], ["community-sometimes", 995, 150, 135],
];
const pins = PINS.map(([name, x, y, size]) => `<img style="position:absolute;left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px" src="data:image/svg+xml;base64,${readFileSync(`public/pins/${name}.svg`).toString("base64")}">`).join("");
const share = `<style>${font(500)}${font(800)}body{background:${PINE};color:#fff;font-family:A;text-align:center}div{position:absolute;left:0;width:1200px;line-height:1}</style>
${pins}<svg style="position:absolute;left:440px;top:42px" width="320" height="320" viewBox="0 0 96 96">${DOOR}</svg>
<div style="top:402px;font-weight:800;font-size:84px;letter-spacing:-1px">Place Compass</div><div style="top:508px;font-weight:500;font-size:48px">Know before you go.</div>`;
writeFileSync("src/app/opengraph-image.png", await draw(share, 1200, 630));
await browser.close();
