/**
 * Zero-dependency static server for the built React app (dist/).
 *
 * Real files ("/assets/index-abc.js", "/favicon.png") are served as-is with long
 * caching for hashed assets, and public pages from their pre-rendered HTML
 * ("/about" → dist/about/index.html). Account and admin URLs get the app.html shell,
 * and everything else the 404 page, matching vercel.json.
 * The API is a separate service (backend/, e.g. https://api.realmovingcanada.ca);
 * the website calls it at VITE_API_BASE.
 *
 * Usage: npm run build && npm start   (port: argv[2], then $PORT, then 3000)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const PORT = Number(process.argv[2]) || Number(process.env.PORT) || 3000;
const INDEX = path.join(ROOT, 'index.html');
const PRIVATE = /^\/(dashboard|admin|login|signup|forgot-password|reset-password|signed-out)(\/|$)/;
const { redirects } = JSON.parse(fs.readFileSync(new URL('./vercel.json', import.meta.url), 'utf8'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

function resolveFile(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath.split('?')[0].split('#')[0]); } catch { return null; }
  const candidate = path.join(ROOT, path.normalize(decoded));
  if (!candidate.startsWith(ROOT)) return null; // path traversal guard
  try {
    if (fs.statSync(candidate).isFile()) return candidate;
    const page = path.join(candidate, 'index.html');
    return fs.existsSync(page) ? page : null;
  } catch {
    return null;
  }
}

function send(res, file, status = 200) {
  const ext = path.extname(file);
  const hashed = file.includes(`${path.sep}assets${path.sep}`);
  res.writeHead(status, {
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
}

if (!fs.existsSync(INDEX)) {
  console.error('[server] dist/index.html not found — run "npm run build" first.');
  process.exit(1);
}

http.createServer((req, res) => {
  const [pathname, query] = req.url.split('?');
  const redirect = redirects.find((r) => r.source === pathname);
  if (redirect) {
    res.writeHead(308, { Location: redirect.destination + (query ? `?${query}` : '') });
    res.end();
    return;
  }
  const file = resolveFile(req.url);
  if (file) return send(res, file);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }
  if (PRIVATE.test(pathname)) send(res, path.join(ROOT, 'app.html')); // React Router renders the route
  else send(res, path.join(ROOT, '404.html'), 404);
}).listen(PORT, () => {
  console.log(`[server] Real Moving Canada is running at http://localhost:${PORT}`);
});
