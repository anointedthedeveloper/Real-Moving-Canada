import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { COMPANY } from '../constants/company.js';
import { SITE_URL, OG_IMAGE, BASE_KEYWORDS } from '../constants/seo.js';

const DEFAULT_TITLE = `Movers in Saskatoon & Across Canada | ${COMPANY.name}`;

/** Head tags for a page. A null value removes the tag; undefined leaves it alone. */
function pageHead(pathname, title, description, { keywords, noindex = false, jsonLd, image, imageAlt } = {}) {
  const fullTitle = title ? `${title} | ${COMPANY.name}` : DEFAULT_TITLE;
  const url = `${SITE_URL}${pathname === '/' ? '/' : pathname.replace(/\/+$/, '')}`;
  const name = (key, value) => ({ tag: 'meta', attr: 'name', key, value, valueAttr: 'content' });
  const property = (key, value) => ({ tag: 'meta', attr: 'property', key, value, valueAttr: 'content' });
  return {
    title: fullTitle,
    tags: [
      name('description', description),
      name('keywords', keywords || BASE_KEYWORDS.join(', ')),
      name('robots', noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'),
      { tag: 'link', attr: 'rel', key: 'canonical', value: noindex ? null : url, valueAttr: 'href' },
      property('og:title', fullTitle),
      property('og:description', description),
      property('og:url', url),
      property('og:image', image || OG_IMAGE),
      property('og:image:width', '1200'),
      property('og:image:height', image ? '800' : '630'),
      property('og:image:alt', imageAlt || 'Real Moving Canada movers carrying a wrapped couch to a moving truck'),
      name('twitter:title', fullTitle),
      name('twitter:description', description),
      name('twitter:image', image || OG_IMAGE),
    ],
    jsonLd: [jsonLd || []].flat(),
  };
}

function setTag({ tag, attr, key, value, valueAttr }) {
  if (value === undefined) return;
  let el = document.head.querySelector(`${tag}[${attr}="${key}"]`);
  if (value === null) { el?.remove(); return; }
  if (!el) {
    el = document.createElement(tag);
    el.setAttribute(attr, key);
    document.head.append(el);
  }
  el.setAttribute(valueAttr, value);
}

// Effects don't run while pre-rendering, so the page's head is collected here instead.
let collected = null;
export function takeHead() {
  const head = collected;
  collected = null;
  return head;
}

/**
 * Per-page SEO: title, description, keywords, canonical URL, Open Graph / Twitter
 * tags, robots and optional JSON-LD structured data. Account pages pass
 * `{ noindex: true }` so they stay out of search results.
 */
export function useDocumentTitle(title, description, options) {
  const { pathname } = useLocation();
  const head = pageHead(pathname, title, description, options);
  if (import.meta.env.SSR) collected = head;
  const headKey = JSON.stringify(head);

  useEffect(() => {
    document.title = head.title;
    head.tags.forEach(setTag);
    // Clears the previous page's data, including what was pre-rendered into the HTML.
    document.head.querySelectorAll('script[data-page]').forEach((s) => s.remove());
    head.jsonLd.forEach((item) => {
      const s = Object.assign(document.createElement('script'), { type: 'application/ld+json', text: JSON.stringify(item) });
      s.dataset.page = 'true';
      document.head.append(s);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headKey]);
}
