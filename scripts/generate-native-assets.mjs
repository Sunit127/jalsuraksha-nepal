/**
 * Android and iOS app assets:  npm run native:assets
 *  - Android launcher icons (legacy + adaptive foreground) and the iOS app
 *    icon and launch image, from the JalSuraksha mark
 *  - siren.wav: the sound of lock-screen flood alarms, so a locked phone rings
 *    with the same siren as the web app (see lib/utilities/alarm-sound.ts; same
 *    rising-yelp synthesis). Android: res/raw (channel "flood-alarm"), 30 s.
 *    iOS: app bundle, 29.5 s (iOS plays the default sound for 30 s or longer).
 */
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";

const RES = "android/app/src/main/res";
const NAVY = "#0f2447";

const mark = ({ rounded, scale, offset, background }) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  ${background ? `<rect width="512" height="512" rx="${rounded ? 256 : 112}" fill="${NAVY}"/>` : ""}
  <g transform="translate(${offset} ${offset}) scale(${scale})">
    <path d="M16 2.5 4.5 6.8v8.1c0 7.3 4.9 12.9 11.5 14.6 6.6-1.7 11.5-7.3 11.5-14.6V6.8L16 2.5Z" fill="#1e3a6e"/>
    <path d="M16 8.2c-2.9 3.6-5.3 6.8-5.3 9.6a5.3 5.3 0 0 0 10.6 0c0-2.8-2.4-6-5.3-9.6Z" fill="#38bdf8"/>
    <path d="M13.4 18.4c.3 1.5 1.4 2.5 2.9 2.7" stroke="#e0f2fe" stroke-width="1.4" stroke-linecap="round" fill="none"/>
  </g>
</svg>`;

const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, size] of Object.entries(densities)) {
  const dir = `${RES}/mipmap-${d}`;
  mkdirSync(dir, { recursive: true });
  const png = (svg, px, file) => sharp(Buffer.from(svg)).resize(px, px).png().toFile(`${dir}/${file}`);
  await png(mark({ rounded: false, scale: 12.5, offset: 56, background: true }), size, "ic_launcher.png");
  await png(mark({ rounded: true, scale: 11, offset: 80, background: true }), size, "ic_launcher_round.png");
  // Adaptive icon foreground: 108 dp canvas, mark inside the 66 dp safe zone.
  await png(mark({ rounded: false, scale: 8.5, offset: 120, background: false }), Math.round(size * 2.25), "ic_launcher_foreground.png");
}
writeFileSync(
  `${RES}/values/ic_launcher_background.xml`,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${NAVY}</color>\n</resources>\n`,
);

// --- Siren: rising yelps, soft-clipped for loudness. ---
function siren(seconds) {
  const RATE = 22_050;
  const out = new Float32Array(Math.round(RATE * seconds));
  for (let at = 0; at + 0.46 < seconds; at += 0.5) {
    const start = Math.round(at * RATE);
    const n = Math.round(0.46 * RATE);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const freq = 650 * Math.pow(1700 / 650, i / n);
      phase = (phase + freq / RATE) % 1;
      const edge = Math.min(1, i / (0.005 * RATE), (n - i) / (0.005 * RATE));
      out[start + i] = (0.5 * (2 * phase - 1) + 0.5 * (phase < 0.5 ? 1 : -1)) * edge;
    }
  }
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.tanh(3 * out[i]);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const buf = Buffer.alloc(44 + out.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + out.length * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(out.length * 2, 40);
  for (let i = 0; i < out.length; i++) buf.writeInt16LE(Math.round((out[i] / peak) * 0.85 * 0x7fff), 44 + i * 2);
  return buf;
}
mkdirSync(`${RES}/raw`, { recursive: true });
writeFileSync(`${RES}/raw/siren.wav`, siren(30));
console.log("android icons and siren written");

// --- iOS: 1024 px opaque icon (iOS rounds the corners), launch image, siren. ---
const IOS = "ios/App/App";
await sharp(Buffer.from(mark({ rounded: false, scale: 12.5, offset: 56, background: false })))
  .resize(1024, 1024)
  .flatten({ background: NAVY })
  .png()
  .toFile(`${IOS}/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`);
// Shown scaled-to-fill, so the mark sits small in the middle of a navy square.
const splashMark = await sharp(Buffer.from(mark({ rounded: false, scale: 12.5, offset: 56, background: false })))
  .resize(560, 560)
  .png()
  .toBuffer();
const splash = await sharp({ create: { width: 2732, height: 2732, channels: 3, background: NAVY } })
  .composite([{ input: splashMark, gravity: "centre" }])
  .png()
  .toBuffer();
for (const f of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]) {
  writeFileSync(`${IOS}/Assets.xcassets/Splash.imageset/${f}`, splash);
}
writeFileSync(`${IOS}/siren.wav`, siren(29.5));
console.log("ios icon, launch image and siren written");
