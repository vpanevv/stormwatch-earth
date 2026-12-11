#!/usr/bin/env node
/**
 * The planet for the link-preview card (src/app/opengraph-image.tsx): the real Earth from the app's textures
 * (scripts/lib/globe.mjs), centred on Africa and Europe with dusk over the Middle East, rising from the bottom of the
 * card so that only its upper half shows. Social crawlers can't run WebGL, so the card needs a still.
 *
 *   npm run og:globe   →  public/og/globe.png (the top CROP rows of a 1000×1000 render, transparent around the planet)
 */
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { renderGlobe } from "./lib/globe.mjs";

const SIZE = 1000;
const RADIUS_FRAC = 0.42; // disc radius 420 px
const VIEW = { lat: 8, lon: 16 };
const SUN = { lat: -21, lon: -26 };
/** Where the planet's centre sits on the 630 px tall card: just below the bottom edge, so its upper half shows. */
const CARD_H = 630;
const CENTER_Y = 668;
const TOP = CENTER_Y - SIZE / 2; // the render's top edge on the card
const CROP = CARD_H - TOP; // the rows of the render that are on the card

const g = await renderGlobe({ size: SIZE, radiusFrac: RADIUS_FRAC, view: VIEW, sun: SUN, ss: 3 });
await mkdir("public/og", { recursive: true });
await sharp(g.png).extract({ left: 0, top: 0, width: SIZE, height: CROP }).png({ compressionLevel: 9 }).toFile("public/og/globe.png");
await writeFile(
  "src/app/og-view.json",
  JSON.stringify({ size: SIZE, crop: CROP, top: TOP, radius: SIZE * RADIUS_FRAC, view: VIEW, sun: SUN }, null, 2) + "\n",
);
console.log(`public/og/globe.png (${SIZE}×${CROP})`);
