// Regenerates the installable-app icons in public/app-icons from the brand
// mark in public/icons/home/logo.svg.  Run: node scripts/generate-app-icons.ts
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const root = new URL('../public/', import.meta.url);
const logo = await readFile(new URL('icons/home/logo.svg', root), 'utf8');
const mark = logo.match(/<path[^>]*d="([^"]+)"/)?.[1];
if (!mark) throw Error('Brand mark path not found in logo.svg');
const orange = '#FE5A01';

// The mark spans roughly x/y 7.5–28.5 of the 36-unit logo; `scale` sets the
// share of the square it fills.  Maskable icons keep it inside the 80% safe zone.
const square = (scale: number, rounded: boolean) => {
  const s = (36 * scale) / 21, offset = 18 - 18 * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect width="36" height="36" ${rounded ? 'rx="8"' : ''} fill="${orange}"/><path transform="translate(${offset} ${offset}) scale(${s})" d="${mark}" fill="#fff"/></svg>`;
};
const outputs: Array<[string, number, string]> = [
  ['icon-192.png', 192, square(0.6, true)],
  ['icon-512.png', 512, square(0.6, true)],
  ['maskable-512.png', 512, square(0.48, false)],
  ['apple-touch-icon.png', 180, square(0.56, false)]
];
for (const [name, size, svg] of outputs) {
  await writeFile(new URL(`app-icons/${name}`, root), await sharp(Buffer.from(svg), { density: 600 }).resize(size, size).png().toBuffer());
  console.log(`wrote app-icons/${name}`);
}
