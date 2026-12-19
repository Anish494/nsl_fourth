import { useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import Icon from './Icon.jsx';
import Logo from './Logo.jsx';
import { initials } from './ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useNotifications } from '../context/NotificationsContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { LANGUAGES, useT } from '../i18n/index.jsx';

const NAV = [
  ['/dashboard', 'dash', 'nav.dashboard'], ['/meetings/new', 'video', 'nav.newMeeting'], ['/join', 'join', 'nav.join'],
  ['/history', 'clock', 'nav.history'], ['/assistant', 'ai', 'nav.assistant'], ['/public', 'globe', 'nav.public'],
];
const NAV2 = [['/notifications', 'bell', 'nav.notifications'], ['/profile', 'user', 'nav.profile'], ['/settings', 'cog', 'nav.settings'], ['/help', 'help', 'nav.help']];

export function LanguageSwitch() {
  const { settings, update } = useSettings();
  const { t } = useT();
  return (
    <select className="lang-select" aria-label={t('common.language')} value={settings.language} onChange={(e) => update({ language: e.target.value })}>
      {LANGUAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
}

export function PublicLayout() {
  const { user } = useAuth();
  const { t } = useT();
  const [menu, setMenu] = useState(false);
  return (
    <>
      <a className="skip" href="#main">{t('common.skipContent')}</a>
      <header className="pub-nav">
        <div className="in">
          <Logo />
          <nav id="pub-links" className={`pub-links${menu ? ' open' : ''}`} aria-label="Main" onClick={() => setMenu(false)}>
            <a className="l" href="/#features">Features</a><a className="l" href="/#how">How it works</a>
            <NavLink className="l" to="/public">{t('nav.public')}</NavLink><NavLink className="l" to="/about">About</NavLink><NavLink className="l" to="/help">Help</NavLink>
            {!user && <Link className="l only-small" to="/signin">Sign in</Link>}
          </nav>
          <div className="pub-actions">
            <LanguageSwitch />
            {user ? <Link className="btn primary sm" to="/dashboard">{t('nav.dashboard')}</Link> : <><Link className="signin-link" to="/signin" style={{ fontWeight: 600 }}>Sign in</Link><Link className="btn primary sm" to="/signup">Get started</Link></>}
            <button className="btn menu-toggle sm" onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu} aria-controls="pub-links"><Icon name="menu" /></button>
          </div>
        </div>
      </header>
      <main id="main"><Outlet /></main>
      <footer className="footer">
        <div className="wrap row spread small muted">
          <span>© 2026 SanketSetu · संकेतसेतु</span>
          <span className="row" style={{ gap: '1rem' }}><Link to="/about">About</Link><Link to="/help">Help</Link><Link to="/help">Privacy</Link><Link to="/settings">Accessibility</Link></span>
        </div>
      </footer>
    </>
  );
}

export function AppLayout() {
  const { user, signOut } = useAuth();
  const { unread } = useNotifications();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  if (!user) return <Navigate to="/signin" state={{ from: loc.pathname }} replace />;
  const link = ([to, icon, key]) => (
    <NavLink key={to} to={to} className="nav" onClick={() => setOpen(false)}>
      <Icon name={icon} />{t(key)}
      {to === '/notifications' && unread > 0 && <span className="count" aria-label={`${unread} unread`}>{unread}</span>}
    </NavLink>
  );
  return (
    <div className="shell">
      <a className="skip" href="#main">{t('common.skipContent')}</a>
      <aside className={`side ${open ? 'open' : ''}`} aria-label="Sidebar">
        <Logo to="/dashboard" />
        <nav aria-label="App">
          {NAV.map(link)}<hr style={{ width: '100%', border: 0, borderTop: '1px solid var(--line)' }} />{NAV2.map(link)}
        </nav>
        <div className="userchip">
          <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
          <div className="grow" style={{ minWidth: 0 }}><strong style={{ display: 'block', fontSize: '.85rem' }}>{user.name}</strong><span className="small muted">{user.role}</span></div>
          <button className="btn ghost sm" onClick={signOut} aria-label={t('nav.signOut')}><Icon name="logout" /></button>
        </div>
      </aside>
      <div>
        <div className="topbar">
          <button className="btn menu-btn sm" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open}><Icon name="menu" /></button>
          <strong>SanketSetu</strong>
          <span className="grow" />
          <LanguageSwitch />
          <Link to="/notifications" className="btn ghost sm" aria-label={unread ? `${t('nav.notifications')}, ${unread} unread` : t('nav.notifications')}>
            <Icon name="bell" />{unread > 0 && <span className="count">{unread}</span>}
          </Link>
        </div>
        <main id="main" className="page"><Outlet /></main>
      </div>
    </div>
  );
}

// Pages that work both signed in and signed out (help, public meetings) pick the layout automatically
export function SharedLayout() {
  const { user } = useAuth();
  return user ? <AppLayout /> : <PublicLayout />;
}
