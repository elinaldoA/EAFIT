// Central de notificações (Perfil → Notificações): o nível da conta, em
// user_metadata.notifyLevel, vale antes das chaves individuais.
//   all   = tudo (cada aviso ainda respeita a sua chave notifyX)
//   basic = só o essencial (BASIC_NOTIFY_KEYS)
//   none  = nenhum aviso automático
// Mantenha em sincronia com app-react/src/lib/notifications.js (Deno e Vite não
// compartilham módulos; notifyLevel.test.js, no app, garante o mesmo resultado).
export type NotifyLevel = 'all' | 'basic' | 'none';

export const BASIC_NOTIFY_KEYS = [
  'notifyEngagement', 'notifyStreakRisk', 'notifyWater', 'notifyDiscomfortFollowup',
  'notifySupplements', 'notifyClasses',
];

export function notifyLevelOf(meta: unknown): NotifyLevel {
  const v = (meta as { notifyLevel?: unknown } | null | undefined)?.notifyLevel;
  return v === 'basic' || v === 'none' ? v : 'all';
}

// O nível permite esta chave? (a chave individual é outra checagem)
export function levelAllows(level: NotifyLevel | undefined, key: string): boolean {
  if (level === 'none') return false;
  if (level === 'basic') return BASIC_NOTIFY_KEYS.includes(key);
  return true;
}
