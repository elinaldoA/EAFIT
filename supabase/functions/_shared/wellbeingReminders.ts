// Lembretes de bem-estar escolhidos pela pessoa em Perfil → Notificações:
//   descanso: 30 min antes da hora de dormir (user_metadata.sleepBedAt)
//   respiração: todo dia no horário escolhido (user_metadata.breathAt), se ainda não respirou
// Mantenha em sincronia com app-react/src/lib/sleep.js e lib/breathing.js (mesmos padrões,
// mesmo cálculo, mesmas tags: o app usa as mesmas para não duplicar e para o toque abrir Corpo).
import type { Lang } from './lang.ts';

export const DEFAULT_BED_AT = '23:00';
export const DEFAULT_BREATH_AT = '21:30';
export const DEFAULT_WAKE_AT = '07:00';
export const WIND_DOWN_LEAD_MIN = 30;

type Text = { title: string; body: string };

export function normalizeTime(raw: unknown): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(raw ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function windDownTime(bedAt: unknown, lead = WIND_DOWN_LEAD_MIN): string | null {
  const b = normalizeTime(bedAt);
  if (!b) return null;
  const total = ((Number(b.slice(0, 2)) * 60 + Number(b.slice(3, 5)) - lead) % 1440 + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function sleepReminderAt(meta: Record<string, unknown> | null | undefined): string {
  return windDownTime(normalizeTime(meta?.sleepBedAt) || DEFAULT_BED_AT) as string;
}

// Registro do sono: o primeiro aviso do dia, na hora de acordar (user_metadata.sleepWakeAt).
export function sleepLogReminderAt(meta: Record<string, unknown> | null | undefined): string {
  return normalizeTime(meta?.sleepWakeAt) || DEFAULT_WAKE_AT;
}

export function sleepLogText(lang: Lang): Text {
  return lang === 'en'
    ? { title: '🌅 Good morning! How did you sleep?', body: 'Log last night in 10 seconds: it tunes today\'s recovery tip.' }
    : { title: '🌅 Bom dia! Como foi a sua noite?', body: 'Registre quanto você dormiu em 10 segundos: isso ajusta a dica de recuperação de hoje.' };
}

export function breathReminderAt(meta: Record<string, unknown> | null | undefined): string {
  return normalizeTime(meta?.breathAt) || DEFAULT_BREATH_AT;
}

export function sleepText(lang: Lang): Text {
  return lang === 'en'
    ? { title: '😴 Time to wind down', body: 'Put your phone away and start slowing down: your body recovers while you sleep.' }
    : { title: '😴 Hora de descansar', body: 'Guarde o celular e comece a desacelerar: seu corpo se recupera dormindo.' };
}

export function breathText(lang: Lang): Text {
  return lang === 'en'
    ? { title: '🧘 Time to breathe', body: 'Three minutes of guided breathing to slow down.' }
    : { title: '🧘 Hora de respirar', body: 'Três minutos de respiração guiada para desacelerar.' };
}
