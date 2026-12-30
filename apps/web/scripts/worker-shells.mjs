// Runs after the Cloudflare build: copies the prerendered pages into the Worker's static files and lists them.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const app = '.next/server/app', out = '.open-next/assets/_shells', pages = [];
const { routes } = JSON.parse(readFileSync('.next/prerender-manifest.json', 'utf8'));
rmSync(out, { recursive: true, force: true });
const copy = (from, to) => { mkdirSync(dirname(join(out, to)), { recursive: true }); cpSync(join(app, from), join(out, to)); };
for (const path of Object.keys(routes)) {
  const name = path === '/' ? 'index' : path.slice(1);
  if (path.startsWith('/_') || !existsSync(join(app, `${name}.html`))) continue; // error pages and plain files
  const meta = JSON.parse(readFileSync(join(app, `${name}.meta`), 'utf8'));
  if (meta.status && meta.status !== 200) continue;
  copy(`${name}.html`, `${name}.html.txt`); copy(`${name}.rsc`, `${name}.rsc.txt`); pages.push(path);
  const segments = join(app, `${name}.segments`);
  if (!existsSync(segments)) continue;
  for (const file of readdirSync(segments, { recursive: true }).map(String).filter(f => f.endsWith('.segment.rsc'))) {
    copy(join(`${name}.segments`, file), join(`${name}.segments`, `${file}.txt`));
    pages.push(`${path}#/${file.slice(0, -'.segment.rsc'.length)}`);
  }
}
if (!pages.includes('/cart')) throw new Error('No prerendered pages found: run the Next.js build first.');

// /shop needs the query string and product/store pages need the database, so Next.js cannot prerender them.
// Ask the finished build for them once, with no database: /shop never reads it, and the other two become the plain fallback.
const { SEO_CATEGORIES } = await import('../src/lib/seo.ts'), { SHELL_ID, SHELL_STORE } = await import('../src/lib/shell-id.ts');
const port = 20000 + Math.floor(Math.random() * 20000), origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], { stdio: 'ignore', env: { ...process.env, DATABASE_URL: '', APP_ORIGIN: 'https://fendoraworld.com' } });
try {
  for (let tries = 0; ; tries++) {
    if (await fetch(`${origin}/cart`).then(r => r.ok, () => false)) break;
    if (tries > 120) throw new Error('The finished build did not start.');
    await new Promise(done => setTimeout(done, 250));
  }
  const save = async (path, to, headers, mark) => {
    const response = await fetch(origin + path, { headers }), text = await response.text();
    if (response.status !== 200 || !text.includes(mark) || text.includes(origin)) throw new Error(`Unexpected answer for ${path}: ${response.status}`);
    mkdirSync(dirname(join(out, to)), { recursive: true }); writeFileSync(join(out, to), text);
  };
  await Promise.all([null, ...Object.keys(SEO_CATEGORIES)].flatMap(category => {
    const path = category ? `/shop?category=${category}` : '/shop', name = category ? `shop@${category}` : 'shop';
    pages.push(`/${name}`);
    return [save(path, `${name}.html.txt`, {}, '</html>'), save(path, `${name}.rsc.txt`, { rsc: '1' }, category ?? 'shop')];
  }));
  await save(`/product/${SHELL_ID}`, 'fallback/product.html.txt', {}, SHELL_ID);
  await save(`/store/${SHELL_STORE}`, 'fallback/store.html.txt', {}, SHELL_STORE);
} finally { server.kill(); }
writeFileSync('.open-next/shells.json', JSON.stringify({ build: readFileSync('.next/BUILD_ID', 'utf8').trim(), pages }));
console.log(`Worker shells: ${pages.filter(p => !p.includes('#')).length} pages.`);
