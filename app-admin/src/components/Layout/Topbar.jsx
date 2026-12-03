import { useLocation } from 'react-router-dom';
import QuickSearch from './QuickSearch';
import UserMenu from './UserMenu';
import { titleForPath } from './nav';

export default function Topbar({ menuOpen, onMenuClick }) {
  const { pathname } = useLocation();
  const title = titleForPath(pathname);
  const cut = title.lastIndexOf(' / ');
  const parent = cut < 0 ? '' : title.slice(0, cut);
  const current = cut < 0 ? title : title.slice(cut + 3);

  return (
    <header className="topbar">
      <button className="topbar__menu-btn" onClick={onMenuClick} aria-label="Abrir menu" aria-expanded={!!menuOpen}>☰</button>
      <div className="topbar__crumb">
        {parent && <><span>{parent}</span><span aria-hidden="true">/</span></>}
        {current && <strong>{current}</strong>}
      </div>
      <div className="topbar__spacer" />
      <QuickSearch />
      <UserMenu />
    </header>
  );
}
