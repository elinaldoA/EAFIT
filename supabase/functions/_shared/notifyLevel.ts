// Central de notificações (Perfil → Notificações): o nível da conta, em
// user_metadata.notifyLevel, vale antes das chaves individuais.
//   all   = tudo (todos os avisos, sem escolha por aviso)
//   basic = só o essencial (BASIC_NOTIFY_KEYS)
//   none  = nenhum aviso automático
// Mantenha em sincronia com app-react/src/lib/notifications.js (Deno e Vite não
// compartilham módulos; notifyLevel.test.js, no app, garante o mesmo resultado).
export type NotifyLevel = 'all' | 'basic' | 'none';

export const BASIC_NOTIFY_KEYS = [
  'notifyEngagement', 'notifyStreakRisk', 'notifyWater', 'notifyDiscomfortFollowup',
  'notifySupplements', 'notifyClasses', 'notifyWorkoutWater',
];

// Incentivos para treinar, correr, caminhar ou pedalar (engagement_rules.kind):
// entram no nível básico. Resumos da semana e o resto são só do "tudo".
export const ACTIVITY_KINDS = [
  'plan_expiring', 'first_workout', 'first_workout_late', 'no_plan', 'second_workout',
  'weekly_goal', 'workout_today', 'comeback', 'activation', 'welcome',
  'run_first', 'run_streak', 'run_goal', 'run_comeback', 'run_today',
  'walk_first', 'walk_today', 'walk_comeback', 'walk_streak', 'walk_goal',
  'bike_first', 'bike_goal', 'bike_comeback', 'bike_streak', 'bike_today',
];

export const engagementKey = (kind: string): string =>
  ACTIVITY_KINDS.includes(kind) ? 'notifyEngagement' : 'notifyEngagementExtra';

export function notifyLevelOf(meta: unknown): NotifyLevel {
  const v = (meta as { notifyLevel?: unknown } | null | undefined)?.notifyLevel;
  return v === 'basic' || v === 'none' ? v : 'all';
}

// O nível permite este aviso? (as chaves notifyX antigas não valem mais)
export function levelAllows(level: NotifyLevel | undefined, key: string): boolean {
  if (level === 'none') return false;
  if (level === 'basic') return BASIC_NOTIFY_KEYS.includes(key);
  return true;
}
