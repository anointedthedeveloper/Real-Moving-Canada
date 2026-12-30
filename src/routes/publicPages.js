import { lazy } from 'react';

/** Code-split public pages. Shared by the routes, idle prefetching and start-up. */
const once = (importer) => {
  const loader = () => importer().then((module) => { loader.module = module; return module; });
  return loader;
};
export const load = {
  services: once(() => import('../pages/public/ServicesPage.jsx')),
  serviceDetail: once(() => import('../pages/public/ServiceDetailPage.jsx')),
  about: once(() => import('../pages/public/AboutPage.jsx')),
  contact: once(() => import('../pages/public/ContactPage.jsx')),
  pricing: once(() => import('../pages/public/PricingPage.jsx')),
  serviceAreas: once(() => import('../pages/public/ServiceAreasPage.jsx')),
  reviews: once(() => import('../pages/public/ReviewsPage.jsx')),
  legal: once(() => import('../pages/public/LegalPage.jsx')),
  quote: once(() => import('../pages/public/QuotePage.jsx')),
};

/**
 * React.lazy() that renders immediately, without a skeleton, when the page's code is
 * already here. Start-up relies on it: a page that suspends while attaching to its
 * pre-rendered HTML can be thrown away and rendered again.
 */
export const lazyPage = (loader) =>
  lazy(() => (loader.module ? { then: (resolve) => resolve(loader.module) } : loader()));

const BY_PATH = {
  '/services': load.services, '/about': load.about, '/contact': load.contact, '/pricing': load.pricing,
  '/service-areas': load.serviceAreas, '/reviews': load.reviews, '/privacy': load.legal, '/terms': load.legal, '/quote': load.quote,
};

/** Downloads the code of the page at `pathname`, if it is a code-split public page. */
export const preloadPage = async (pathname) =>
  (pathname.startsWith('/services/') ? load.serviceDetail : BY_PATH[pathname])?.();
