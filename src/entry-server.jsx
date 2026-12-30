import { StrictMode } from 'react';
import { prerender } from 'react-dom/static';
import { StaticRouter } from 'react-router-dom';
import App from './App.jsx';
import { takeHead } from './hooks/useDocumentTitle.js';

export { SITE_URL } from './constants/seo.js';
export { SERVICES } from './constants/services.js';

/** Renders one public page to HTML at build time (scripts/prerender.mjs). */
export async function render(url) {
  takeHead();
  const { prelude } = await prerender(
    <StrictMode><App Router={StaticRouter} routerProps={{ location: url }} /></StrictMode>,
    // Keep lazy pages inline in the document instead of swapping them in with scripts.
    { progressiveChunkSize: Number.MAX_SAFE_INTEGER, onError(error) { throw error; } },
  );
  return { html: await new Response(prelude).text(), head: takeHead() };
}
