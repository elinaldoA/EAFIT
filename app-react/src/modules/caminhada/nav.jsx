import { t } from '../../lib/i18n';

const svg = children => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);

// Abas próprias do EAFIT Walk na navegação inferior (components/BottomNav.jsx).
export const WALK_NAV_ITEMS = [
  {
    key: 'inicio',
    label: t('Início'),
    icon: svg(<><path d="M3 11l9-8 9 8" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></>),
  },
  {
    key: 'caminhar',
    label: t('Caminhar'),
    icon: svg(<><circle cx="13" cy="4.5" r="2" /><path d="M9 21l2.5-6.5L9 12l2-4 3 2 3 1" /><path d="M12.5 14.5L15 21" /><path d="M9 12l-3 1.5" /></>),
  },
  {
    key: 'voce',
    label: t('Você'),
    icon: svg(<><path d="M3 3v18h18" /><polyline points="7 15 11 10 14 13 20 6" /></>),
  },
];
