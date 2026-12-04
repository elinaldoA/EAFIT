// Ícones de traço (24×24, stroke currentColor) do app. Em vez de emoji, que muda
// de aparência em cada aparelho, os itens de menu usam estes; um emoji sem
// ícone correspondente continua aparecendo como emoji (temporadas, esportes).
const PATHS = {
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" /></>,
  run: <><circle cx="14" cy="4" r="2" /><path d="m8 22 3-6-3-3 3-5 4 3 3 1M6 12l2-3" /></>,
  ruler: <path d="m21 8-3-3L4 19l3 3zM8 8l2 2M12 12l2 2M16 16l-2-2" />,
  target: <><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></>,
  nutrition: <path d="M12 7c-2-2-7-1.5-7 4 0 5 3 10 7 10s7-5 7-10c0-5.5-5-6-7-4zM12 7c0-2 1-4 3-5" />,
  trend: <path d="m3 17 6-6 4 4 8-8M15 7h6v6" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6M17 4.5a3.5 3.5 0 0 1 0 7M22 20c0-3-2-5-5-5.7" /></>,
  message: <path d="M21 12a8 8 0 0 1-11.5 7.2L3 21l1.8-5.5A8 8 0 1 1 21 12z" />,
  globe: <><circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20" /></>,
  bell: <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4" />,
  mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4" /></>,
  pause: <path d="M10 4H6v16h4zM18 4h-4v16h4z" />,
  heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  cap: <path d="M22 9 12 4 2 9l10 5zM6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5" />,
  save: <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3" />,
  megaphone: <path d="M3 11v2a1 1 0 0 0 1 1h3l8 4V6L7 10H4a1 1 0 0 0-1 1zM19 8a5 5 0 0 1 0 8" />,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  download: <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3" />,
  upload: <path d="M12 15V3m0 0L8 7m4-4 4 4M4 17v3h16v-3" />,
  bandage: <g transform="rotate(-45 12 12)"><rect x="2" y="8" width="20" height="8" rx="4" /><path d="M8.5 8v8M15.5 8v8M11 11h.01M13 13h.01" /></g>,
  clipboard: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 11h6M9 15h4" /></>,
  hourglass: <path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" />,
  alert: <path d="M12 4 2 20h20zM12 10v4M12 17h.01" />,
  refresh: <path d="M20 11a8 8 0 0 0-14-5L4 8M4 4v4h4M4 13a8 8 0 0 0 14 5l2-2M20 20v-4h-4" />,
  money: <><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></>,
  puzzle: <path d="M9 5a2 2 0 1 1 4 0h5v5a2 2 0 1 1 0 4v5h-5a2 2 0 1 0-4 0H4v-5a2 2 0 1 0 0-4V5z" />,
  trophy: <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a4 4 0 0 0 4 4M16 6h4a4 4 0 0 1-4 4M12 13v4M8 21h8M10 17h4v4h-4z" />,
  link: <path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l1-1" />,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m5 20 9-8 7 6" /></>,
  pencil: <path d="M4 20h4L20 8l-4-4L4 16zM14 6l4 4" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  flame: <path d="M12 3c1 4 6 5 6 11a6 6 0 0 1-12 0c0-3 2-4 2-6 1 1 2 2 2 3 1-2 2-5 2-8z" />,
  flag: <path d="M5 21V4h13l-3 4.5L18 13H5" />,
  tag: <><path d="M3 12V3h9l9 9-9 9z" /><path d="M8 8h.01" /></>,
  file: <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  folder: <path d="M3 6h6l2 2h10v11H3z" />,
  cross: <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" />,
  moon: <path d="M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z" />,
  bellOff: <path d="M6 8a6 6 0 0 1 10-4.5M18 8c0 7 3 9 3 9H8M6 9c-.3 6-3 8-3 8h2M10 21h4M3 3l18 18" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.8-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.8 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7h.1a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.4 1z" /></>,
  dumbbell: <path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" />,
  userPlus: <><circle cx="10" cy="8" r="4" /><path d="M3 20c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6" /></>,
};

// emoji → nome do ícone
const BY_EMOJI = {
  '👤': 'user', '🏃': 'run', '📏': 'ruler', '🎯': 'target', '🍽️': 'nutrition', '🍽': 'nutrition',
  '📈': 'trend', '🤝': 'users', '💬': 'message', '🌐': 'globe', '🔔': 'bell', '🎙️': 'mic', '🎙': 'mic',
  '⏸': 'pause', '⏸️': 'pause', '🩺': 'heart', '🔒': 'lock', '🔐': 'lock', '🧑‍🏫': 'users', '🎓': 'cap',
  '💾': 'save', '📣': 'megaphone',
  '🔕': 'bellOff', '⚡': 'bolt', '📅': 'calendar', '📥': 'download', '📤': 'upload', '🩹': 'bandage', '🦴': 'bandage', '📋': 'clipboard', '⏳': 'hourglass',
  '🚨': 'alert', '⚠': 'alert', '🔄': 'refresh', '🔁': 'refresh', '💰': 'money', '🧩': 'puzzle', '🏆': 'trophy', '🔗': 'link', '🖼': 'image',
  '✏': 'pencil', '📝': 'pencil', '📊': 'chart', '🔥': 'flame', '🏁': 'flag', '🏷': 'tag', '📄': 'file', '🕒': 'clock', '📸': 'camera',
  '⚙': 'gear', '🏋': 'dumbbell', '📷': 'camera', '🗂': 'folder', '🚑': 'cross', '😴': 'moon', '👋': 'userPlus',
};

// o mesmo emoji vem com ou sem o seletor de variação (U+FE0F)
const nameFor = emoji => BY_EMOJI[emoji] || BY_EMOJI[String(emoji).replace(/\uFE0F/g, '')];

export const hasIconFor = emoji => !!nameFor(emoji);

// Mostra o ícone de traço do emoji, ou o próprio emoji se não houver um.
// `inline` acompanha o tamanho do texto; `tone` colore alertas.
export default function UiIcon({ icon, inline, tone }) {
  const name = nameFor(icon);
  if (!name) return icon;
  return (
    <svg className={['ui-icon', inline && 'ui-icon--inline', tone && `ui-icon--${tone}`].filter(Boolean).join(' ')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
