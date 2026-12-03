import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { groupTabs, hintForPath, sectionForPath, tabForPath } from './nav';
import { FAVORITES_MAX, toggleFavorite, useFavorites } from '../../lib/favorites';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import AdminAccessProvider from '../../context/AdminAccessProvider';
import { useAdminAccess } from '../../context/useAdminAccess';
import { isHidden } from '../../lib/adminAccess';
import EmptyState from '../EmptyState';
import Loading from '../Loading';
import ErrorBoundary from '../ErrorBoundary';
import IdleSessionGuard from '../IdleSessionGuard';
import SoftFailNotice from '../SoftFailNotice';
import { RetryContext } from '../../context/retryContext';

const COLLAPSED_KEY = 'sidebarCollapsed';

// Menu lateral do desktop começa recolhido (só ícones); a escolha fica salva.
function initialCollapsed() {
  try { return localStorage.getItem(COLLAPSED_KEY) !== '0'; } catch { return true; }
}

function Shell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  function toggleCollapsed() {
    setCollapsed(c => {
      try { localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1'); } catch { /* sem storage: vale só nesta visita */ }
      return !c;
    });
  }
  const { pathname } = useLocation();
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  const { hiddenScreens } = useAdminAccess();
  const section = sectionForPath(pathname);
  const tabs = section ? section.tabs.filter(t => !isHidden(hiddenScreens, t.to)) : [];
  const showTabs = section && tabs.length > 1 && tabForPath(pathname);
  const groups = groupTabs(tabs);
  const current = groups.find(g => g.members.some(t => t.to === pathname));
  // Tela oculta para este admin (Sistema → Administradores): só interface.
  const blocked = isHidden(hiddenScreens, pathname);
  const mainRef = useRef(null);
  const firstRoute = useRef(true);

  // Navegar não recarrega a página: leva o foco ao conteúdo para o leitor de tela
  // anunciar a tela nova (e o teclado não ficar preso no link do menu).
  useEffect(() => {
    if (firstRoute.current) { firstRoute.current = false; return; }
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);
  const favorites = useFavorites();
  const pinned = favorites.includes(pathname);
  const hint = hintForPath(pathname);

  // Menu lateral (celular): Esc fecha, a página de trás não rola, e se a
  // janela crescer até o layout de desktop ele fecha sozinho.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = e => { if (e.key === 'Escape') setMenuOpen(false); };
    const wide = window.matchMedia?.('(min-width: 901px)');
    const onWide = e => { if (e.matches) setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    wide?.addEventListener?.('change', onWide);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      wide?.removeEventListener?.('change', onWide);
      document.body.style.overflow = prevOverflow;
    };
  }, [menuOpen]);

  // Faixa de abas rola de lado no celular: mantém a aba atual à vista.
  useEffect(() => {
    for (const selector of ['.tabs__btn--active', '.subnav__link--active']) {
      mainRef.current?.querySelector(selector)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }, [pathname]);

  const content = blocked
    ? <EmptyState icon="🔒" label="Você não tem acesso a esta tela. Fale com um superadmin se precisar dela." />
    : (
      <RetryContext.Provider value={retry}>
        <ErrorBoundary key={`${pathname}#${attempt}`}><Suspense fallback={<Loading />}><Outlet /></Suspense></ErrorBoundary>
      </RetryContext.Provider>
    );

  return (
    <div className="shell">
      <IdleSessionGuard />
      <button type="button" className="skip-link" onClick={() => mainRef.current?.focus()}>Pular para o conteúdo</button>
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
      <div className="shell__main">
        <Topbar menuOpen={menuOpen} onMenuClick={() => setMenuOpen(true)} />
        <main className="shell__content" id="conteudo" tabIndex={-1} ref={mainRef}>
          <SoftFailNotice />
          {showTabs ? (
            <>
              {/* O menu e o topo já dizem a seção: o título fica só para leitor de tela. */}
              <h1 className="sr-only">{section.label}</h1>
              <div className="section-nav">
                <nav className="tabs" aria-label={section.label}>
                  {groups.map(g => (
                    <Link
                      key={g.label}
                      to={g.members[0].to}
                      aria-current={g === current ? (g.members.length > 1 ? 'true' : 'page') : undefined}
                      title={g.members.length > 1 ? g.members.map(t => t.label).join(', ') : hintForPath(g.members[0].to) || undefined}
                      className={`tabs__btn ${g === current ? 'tabs__btn--active' : ''}`}
                    >
                      {g.label}
                    </Link>
                  ))}
                </nav>
                <button
                  type="button" className={`pin-btn ${pinned ? 'pin-btn--on' : ''}`}
                  aria-pressed={pinned}
                  title={pinned ? 'Tirar das fixadas' : (favorites.length >= FAVORITES_MAX ? `Limite de ${FAVORITES_MAX} telas fixadas` : 'Fixar esta tela no menu')}
                  disabled={!pinned && favorites.length >= FAVORITES_MAX}
                  onClick={() => toggleFavorite(pathname)}
                >
                  {pinned ? '★ Fixada' : '☆ Fixar'}
                </button>
              </div>
              {current?.members.length > 1 && (
                <nav className="subnav" aria-label={current.label}>
                  {current.members.map(t => (
                    <NavLink
                      key={t.to}
                      to={t.to}
                      end
                      title={hintForPath(t.to) || undefined}
                      className={({ isActive }) => `subnav__link ${isActive ? 'subnav__link--active' : ''}`}
                    >
                      {t.label}
                    </NavLink>
                  ))}
                </nav>
              )}
              {hint && <p className="tabs__hint">{hint}</p>}
              <div className="section-body">{content}</div>
            </>
          ) : content}
        </main>
        <footer className="shell__footer">
          <span>© {new Date().getFullYear()} EAFIT · Painel administrativo</span>
        </footer>
      </div>
    </div>
  );
}

export default function Layout() {
  return <AdminAccessProvider><Shell /></AdminAccessProvider>;
}
