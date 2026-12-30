import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Public site address used in index.html (%VITE_SITE_URL%), canonical links and the sitemap.
process.env.VITE_SITE_URL ||= 'https://www.realmovingcanada.ca';

export default defineConfig({
  plugins: [react()],
  publicDir: 'static',
  define: { __BUILD_YEAR__: new Date().getFullYear() },
  server: {
    port: 5173,
    // `npm run dev:api` serves the API locally; the frontend calls it as /api like in production.
    proxy: { '/api': 'http://localhost:4000' },
  },
});
