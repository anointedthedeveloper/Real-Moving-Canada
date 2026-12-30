/**
 * Post-build step for search engines. Turns the single-page build into real pages:
 *  - dist/<route>/index.html  every public page with its own title, description, canonical,
 *                             structured data and full content (hydrated by src/main.jsx)
 *  - dist/app.html            empty noindex shell for account/admin pages (see vercel.json)
 *  - dist/404.html            served with a 404 status for unknown URLs
 *  - dist/sitemap.xml, dist/robots.txt
 * A new public route must be added to PAGES below, otherwise it is answered with a 404.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, SITE_URL, SERVICES } from '../.ssr/entry-server.js';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

const PAGES = [
  { path: '/', priority: '1.0' },
  { path: '/services', priority: '0.9' },
  ...SERVICES.map((s) => ({ path: `/services/${s.slug}`, priority: '0.8' })),
  { path: '/quote', priority: '0.9' },
  { path: '/pricing', priority: '0.8' },
  { path: '/service-areas', priority: '0.8' },
  { path: '/about', priority: '0.7' },
  { path: '/contact', priority: '0.8' },
  { path: '/reviews', priority: '0.6' },
  { path: '/privacy', priority: '0.3' },
  { path: '/terms', priority: '0.3' },
];

const template = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const ROOT = /<div id="root">[\s\S]*<\/div>(?=\s*<\/body>)/;
if (!ROOT.test(template)) throw new Error('[prerender] #root not found in dist/index.html');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Applies the tags from pageHead() to the HTML template, like useDocumentTitle does in the browser. */
function applyHead(html, { title, tags, jsonLd }) {
  let out = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`);
  const extra = [];
  for (const { tag, attr, key, value, valueAttr } of tags) {
    if (value === undefined) continue; // keep the template's default
    const existing = new RegExp(`[ \\t]*<${tag} ${attr}="${key}"[^>]*>\\n?`);
    const line = value === null ? '' : `    <${tag} ${attr}="${key}" ${valueAttr}="${esc(value)}" />\n`;
    if (existing.test(out)) out = out.replace(existing, () => line);
    else if (line) extra.push(line);
  }
  jsonLd.forEach((item) => extra.push(`    <script type="application/ld+json" data-page="true">${JSON.stringify(item).replace(/</g, '\\u003c')}</script>\n`));
  return out.replace('</head>', () => `${extra.join('')}  </head>`);
}

function write(file, html) {
  const target = path.join(dist, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html);
}

async function pageHtml(url) {
  const { html, head } = await render(url);
  if (!head || !/<h1[\s>]/.test(html)) throw new Error(`[prerender] ${url} did not render its content`);
  // React puts image preloads in front of the markup; they belong in <head>.
  const preloads = [];
  const body = html.replace(/^(?:<link [^>]*>)+/, (links) => { preloads.push(links); return ''; });
  return applyHead(template, head)
    .replace(ROOT, () => `<div id="root" data-prerendered="${url}">${body}</div>`)
    .replace('</head>', () => `${preloads.length ? `    ${preloads[0]}\n` : ''}  </head>`);
}

const titles = new Map();
for (const { path: url } of PAGES) {
  const html = await pageHtml(url);
  if (/name="robots" content="noindex/.test(html)) throw new Error(`[prerender] ${url} is noindex`);
  const title = html.match(/<title>(.*?)<\/title>/)[1];
  if (titles.has(title)) throw new Error(`[prerender] ${url} and ${titles.get(title)} share a title`);
  titles.set(title, url);
  write(path.join(url, 'index.html'), html);
}
write('404.html', await pageHtml('/404'));
write('app.html', template
  .replace(/(<meta name="robots" content=")[^"]*/, '$1noindex, nofollow')
  .replace(/[ \t]*<link rel="canonical"[^>]*>\n?/, ''));

write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map((p) => `  <url><loc>${SITE_URL}${p.path}</loc><priority>${p.priority}</priority></url>`).join('\n')}
</urlset>
`);

// Account pages are kept out of search by their noindex tag. They must stay crawlable
// here: a page blocked in robots.txt can still be listed because the tag is never seen.
write('robots.txt', `User-agent: *
Allow: /
Allow: /api/public/
Disallow: /api/

Sitemap: ${SITE_URL}/sitemap.xml
`);
console.log(`[prerender] ${PAGES.length} pages, 404.html, app.html, sitemap.xml and robots.txt written for ${SITE_URL}`);
