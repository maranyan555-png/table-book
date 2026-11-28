import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '../css/styles.css';
import { i18n, t } from './shared';
import { ready } from './api';
import { SessionProvider } from './session';
import App from './App';

i18n.init();

// Links from the old version (/#/r/3, /admin#/admin/users) still work: move them to the clean address
if (location.hash.startsWith('#/')) history.replaceState(null, '', location.hash.slice(1));

const root = createRoot(document.getElementById('root'));
// Start once the server's API constants are known
ready.then(
  () => root.render(
    <StrictMode>
      <BrowserRouter>
        <SessionProvider>
          <App />
        </SessionProvider>
      </BrowserRouter>
    </StrictMode>,
  ),
  () => root.render(
    <main className="main">
      <div className="container section">
        <div className="empty">
          <div className="empty-icon" aria-hidden="true">⚠</div>
          <h3>{t('errors.title')}</h3>
          <p className="muted">{t('errors.server_unavailable')}</p>
        </div>
      </div>
    </main>,
  ),
);
