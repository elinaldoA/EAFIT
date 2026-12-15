import { t } from '../lib/i18n';
import NavBar from './NavBar';
import { BASE_TABS } from '../modules/registry';
const ITEMS = [
  { key: 'treino', label: t('Treino') },
  { key: 'historico', label: t('Histórico') },
  { key: 'hidratacao', label: t('Água') },
  { key: 'nutricao', label: t('Nutrição') },
  { key: 'dash', label: t('Evolução') },
  { key: 'suplementos', label: t('Suplementos') },
  { key: 'perfil', label: t('Perfil') },
];

const ICONS = {
  treino: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="10" width="4" height="4" rx="1" /><rect x="18" y="10" width="4" height="4" rx="1" />
      <rect x="6" y="7" width="2" height="10" rx="1" /><rect x="16" y="7" width="2" height="10" rx="1" />
      <line x1="8" y1="12" x2="16" y2="12" />
    </svg>
  ),
  historico: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="17" rx="2" /><line x1="3" y1="9" x2="21" y2="9" />
      <line x1="8" y1="2" x2="8" y2="6" /><line x1="16" y1="2" x2="16" y2="6" />
      <polyline points="8.5 14.5 10.5 16.5 15.5 12" />
    </svg>
  ),
  hidratacao: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2s7 8.5 7 13a7 7 0 0 1-14 0c0-4.5 7-13 7-13z" />
    </svg>
  ),
  nutricao: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 7c-2-2-7-1.5-7 4 0 5 3 10 7 10s7-5 7-10c0-5.500-5-6-7-4z" />
      <path d="M12 7c0-2 1-4 3-5" />
    </svg>
  ),
  dash: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" />
      <line x1="6" y1="20" x2="6" y2="14" /><line x1="2" y1="20" x2="22" y2="20" />
    </svg>
  ),
  suplementos: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.5 20.5a4.95 4.95 0 0 1-7-7l9-9a4.95 4.95 0 0 1 7 7z" /><line x1="8.5" y1="8.5" x2="15.5" y2="15.5" />
    </svg>
  ),
  perfil: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
    </svg>
  ),
};

// Nome de uma aba (para o título da janela): as do app ou as próprias do módulo.
export function navLabel(key, extraItems = []) {
  return [...ITEMS, ...extraItems].find(item => item.key === key)?.label || null;
}

// `tabs`: abas do módulo de esporte (modules/registry.js), na ordem;
// `moreTabs`: as que ficam no menu "Mais"; `extraItems`: as abas próprias dele ({ key, label, icon }).
export default function BottomNav({ active, onChange, badges = {}, tabs = BASE_TABS, moreTabs = [], extraItems = [] }) {
  const all = [...ITEMS, ...extraItems];
  const items = tabs
    .map(key => all.find(item => item.key === key))
    .filter(Boolean)
    .map(item => ({ ...item, icon: item.icon || ICONS[item.key], badge: badges[item.key] }));
  return <NavBar items={items} more={moreTabs} active={active} onChange={onChange} label={t('Navegação principal')} highlight={tabs.includes('treino') && tabs.length > 4 ? 'treino' : undefined} />;
}
