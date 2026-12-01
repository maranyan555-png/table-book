// Layout (header, footer), routes and page guards.
import { useEffect, useLayoutEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { i18n, t } from './shared';
import { api, AppError } from './api';
import { useCart } from './cart';
import { useSession } from './session';
import { closeConfirm, ConfirmHost, Empty, errorText, PageLoading, toast, Toasts } from './ui';
import { useTitle } from './hooks';
import Home from './pages/Home';
import Restaurant from './pages/Restaurant';
import { Login, Register } from './pages/Auth';
import Account from './pages/Account';
import Booking from './pages/Booking';
import Checkout from './pages/Checkout';
import Order from './pages/Order';
import Contact from './pages/Contact';
import Admin from './pages/admin/Admin';

export function NotFound({ text }) {
  useTitle(text || t('errors.not_found'));
  return (
    <div className="container section">
      <Empty icon="🍽" title={text || t('errors.not_found')}>
        <Link className="btn btn-primary" to="/">{t('common.toHome')}</Link>
      </Empty>
    </div>
  );
}

// What a page shows when loading its data failed
export function LoadError({ error }) {
  const loc = useLocation();
  if (error instanceof AppError && error.code === 'not_found') return <NotFound />;
  if (error instanceof AppError && error.code === 'unauthorized') {
    return <Navigate replace to={'/login?next=' + encodeURIComponent(loc.pathname + loc.search)} />;
  }
  return <div className="container section"><Empty icon="⚠" title={t('errors.title')} text={errorText(error)} /></div>;
}

// Pages for signed-in users (and the admin panel for the administrator only)
function Guard({ admin, children }) {
  const { user, known } = useSession();
  const loc = useLocation();
  if (!known) return <PageLoading />;
  if (!user) return <Navigate replace to={'/login?next=' + encodeURIComponent(loc.pathname + loc.search)} />;
  if (admin && user.role !== 'admin') return <NotFound text={t('errors.forbidden')} />;
  return children;
}

// ---------- header ----------
const THEME_KEY = 'tablebook.theme';
function useTheme() {
  const [theme, setTheme] = useState(() => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'));
  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);
  useEffect(() => {
    // Without a saved choice the theme follows the system setting
    const media = matchMedia('(prefers-color-scheme: dark)');
    const saved = () => { try { return localStorage.getItem(THEME_KEY); } catch { return null; } };
    const onMedia = (e) => { if (!saved()) setTheme(e.matches ? 'dark' : 'light'); };
    // Theme changed in another tab
    const onStorage = (e) => { if (e.key === THEME_KEY) setTheme(e.newValue || (media.matches ? 'dark' : 'light')); };
    media.addEventListener('change', onMedia);
    window.addEventListener('storage', onStorage);
    return () => { media.removeEventListener('change', onMedia); window.removeEventListener('storage', onStorage); };
  }, []);
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, next); } catch { /* storage unavailable */ }
    setTheme(next);
  };
  return [theme, toggle];
}

function Header() {
  const { user, refresh } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [theme, toggleTheme] = useTheme();
  const [navOpen, setNavOpen] = useState(false);
  const cartItems = useCart();
  const count = Object.values(cartItems.items).reduce((n, q) => n + q, 0);

  useEffect(() => { setNavOpen(false); }, [pathname]);
  useEffect(() => { document.body.classList.toggle('nav-open', navOpen); }, [navOpen]);

  const link = (to, label) => {
    const active = to === '/' ? pathname === '/' : pathname.startsWith(to);
    return <Link to={to} className={'nav-link' + (active ? ' active' : '')}>{label}</Link>;
  };
  const logout = async () => {
    try { await api.logout(); } catch { /* signed out here anyway */ }
    toast(t('auth.loggedOut'));
    await refresh();
    navigate('/');
  };
  const themeLabel = t(theme === 'dark' ? 'nav.themeLight' : 'nav.themeDark');

  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <Link to="/" className="brand" aria-label="Table-Book">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32"><rect width="32" height="32" rx="8" /><path d="M8 13h16M10 13v9M22 13v9M13 9h6" /></svg>
          </span>
          <span className="brand-name">Table<span>-Book</span></span>
        </Link>
        <nav className="nav" id="nav" aria-label="main">
          {link('/', t('nav.restaurants'))}
          {user ? link('/me', t('nav.myBookings')) : null}
          {count ? link('/checkout', t('nav.cart', { n: count })) : null}
          {link('/contact', t('nav.contact'))}
          {user && user.role === 'admin' ? link('/admin', t('nav.admin')) : null}
          {user ? (
            <>
              <span className="nav-user" title={user.email}>
                <span className="avatar">{Array.from(user.name)[0] || '?'}</span>
                <span className="nav-user-name">{user.name}</span>
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>{t('nav.logout')}</button>
            </>
          ) : (
            <>
              {link('/login', t('nav.login'))}
              <Link to="/register" className="btn btn-primary btn-sm">{t('nav.register')}</Link>
            </>
          )}
        </nav>
        <button className="icon-btn theme-toggle" type="button" aria-label={themeLabel} title={themeLabel} onClick={toggleTheme}>
          <svg className="ic-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
          <svg className="ic-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
        </button>
        <button type="button" className="icon-btn nav-toggle" aria-expanded={navOpen} aria-controls="nav" aria-label={t('nav.menu')}
          onClick={() => setNavOpen(!navOpen)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
      </div>
    </header>
  );
}

// ---------- footer ----------
function Footer({ lang, onLang }) {
  // The language selector appears automatically when more than one locale is loaded
  const langs = Object.values(i18n.locales);
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <span>© {new Date().getFullYear()} Table-Book</span>
        <span className="footer-note">{t('footer.note')}</span>
        <Link to="/contact" className="footer-link">{t('footer.contact')}</Link>
        {langs.length > 1 ? (
          <label className="lang-select">
            <span className="sr-only">{t('footer.language')}</span>
            <select value={lang} onChange={(e) => onLang(e.target.value)}>
              {langs.map((l) => <option key={l.code} value={l.code}>{l.meta.name}</option>)}
            </select>
          </label>
        ) : null}
      </div>
    </footer>
  );
}

// Page changes: back to the top (unless ?keepScroll), close an open confirm dialog
function OnNavigate() {
  const { pathname, search } = useLocation();
  useLayoutEffect(() => {
    closeConfirm();
    if (!new URLSearchParams(search).get('keepScroll')) window.scrollTo(0, 0);
  }, [pathname, search]);
  return null;
}

export default function App() {
  const [lang, setLang] = useState(i18n.current);
  const changeLang = (code) => { i18n.setLang(code); setLang(i18n.current); };
  return (
    // key: a new language re-renders every text
    <div key={lang} className="app">
      <a className="skip-link" href="#main">{t('nav.skip')}</a>
      <Header />
      <main id="main" className="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/r/:id" element={<Restaurant />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/me" element={<Guard><Account /></Guard>} />
          <Route path="/booking/:id" element={<Guard><Booking /></Guard>} />
          <Route path="/checkout" element={<Guard><Checkout /></Guard>} />
          <Route path="/order/:id" element={<Guard><Order /></Guard>} />
          <Route path="/admin/:tab?/:id?" element={<Guard admin><Admin /></Guard>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer lang={lang} onLang={changeLang} />
      <Toasts />
      <ConfirmHost />
      <OnNavigate />
    </div>
  );
}
