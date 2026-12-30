import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App.jsx';
import { preloadPage } from './routes/publicPages.js';
import './styles/index.css';

const root = document.getElementById('root');
const app = <StrictMode><App /></StrictMode>;
const pathname = window.location.pathname.replace(/\/+$/, '') || '/';

// These start from drafts saved on the device or the query string, so their first
// render can differ from the pre-rendered HTML and must replace it.
const PERSONAL = ['/quote', '/pricing'];

function start() {
  if (root.dataset.prerendered === pathname && !PERSONAL.includes(pathname)) hydrateRoot(root, app);
  else createRoot(root).render(app);
}

// The pre-rendered page stays on screen while its code downloads.
if (root.dataset.prerendered) preloadPage(pathname).catch(() => {}).then(start);
else start();
