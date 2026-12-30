import { useEffect } from 'react';
import { load } from '../routes/publicPages.js';

/**
 * Once the first page has loaded and the browser is idle, download the code for the
 * most visited pages so moving between them is instant (no skeleton flash).
 */
const COMMON_PAGES = [load.services, load.serviceDetail, load.about, load.contact, load.quote];

export function usePrefetchRoutes() {
  useEffect(() => {
    if (navigator.connection?.saveData) return undefined;
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1500));
    const cancel = window.cancelIdleCallback || clearTimeout;
    const id = idle(() => COMMON_PAGES.forEach((loadPage) => loadPage().catch(() => {})));
    return () => cancel(id);
  }, []);
}
