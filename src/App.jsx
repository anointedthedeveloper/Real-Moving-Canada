import { BrowserRouter } from 'react-router-dom';
import ScrollToTop from './components/common/ScrollToTop.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import AppRoutes from './routes/AppRoutes.jsx';
import { usePrefetchRoutes } from './hooks/usePrefetchRoutes.js';

/** `Router` is swapped for a static one when pages are pre-rendered (entry-server.jsx). */
export default function App({ Router = BrowserRouter, routerProps }) {
  usePrefetchRoutes();
  return (
    <Router {...routerProps}>
      <ScrollToTop />
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </Router>
  );
}
