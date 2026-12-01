import { t } from './i18n';
import { isNative } from './native';
import { requestNativeNotificationPermission, sendNativeNotification } from './nativeReminders';
// Lembretes (check e botão de teste): no app Android usam notificações locais;
// no navegador, a API Notification. Diferente de isNotificationSupported, que é
// só a API do navegador (quem lê Notification.permission precisa dela).
export function isReminderSupported() {
  return isNative() || isNotificationSupported();
}

export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

// No iOS Safari, notificações (inclusive push) só existem depois de instalar
// o app na tela de início (iOS 16.4+) — abrir pelo Safari normal nunca terá
// `Notification` no `window`, então vale avisar o motivo em vez de só dizer
// "não suportado".
export function isIosSafariNotInstalled() {
  if (typeof navigator === 'undefined') return false;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true;
  return isIos && !isStandalone;
}

export async function requestNotificationPermission() {
  if (isNative()) return requestNativeNotificationPermission();
  if (!isNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.requestPermission();
}

// Central de notificações (Perfil → Notificações): o nível da conta, em
// user_metadata.notifyLevel, vale antes das chaves individuais.
//   all   = tudo (cada aviso ainda respeita a sua chave notifyX)
//   basic = só o essencial (BASIC_NOTIFY_KEYS)
//   none  = nenhum aviso automático
// Mantenha em sincronia com supabase/functions/_shared/notifyLevel.ts (Deno e Vite não
// compartilham módulos; notifyLevel.test.js garante o mesmo resultado).
export const NOTIFY_LEVELS = ['all', 'basic', 'none'];
export const BASIC_NOTIFY_KEYS = [
  'notifyEngagement', 'notifyStreakRisk', 'notifyWater', 'notifyDiscomfortFollowup',
  'notifySupplements', 'notifyClasses',
];

export function notifyLevelOf(meta) {
  const v = meta?.notifyLevel;
  return v === 'basic' || v === 'none' ? v : 'all';
}

export function levelAllows(level, key) {
  if (level === 'none') return false;
  if (level === 'basic') return BASIC_NOTIFY_KEYS.includes(key);
  return true;
}

// Preferências novas (streak, inatividade, resumo semanal, recordes) são opt-out: um
// campo ausente em user_metadata (usuário que já tinha o switch mestre ligado antes
// dessas preferências existirem) conta como ligado. O nível da central vem antes;
// o e-mail não depende dele (não é notificação do aparelho).
export function isNotifyEnabled(meta, key) {
  if (key !== 'notifyEmail' && !levelAllows(notifyLevelOf(meta), key)) return false;
  return meta?.[key] !== false;
}

export async function sendNotification(title, options) {
  if (isNative()) return sendNativeNotification(title, options);
  if (!isNotificationSupported()) throw new Error(t('Notificações não suportadas neste navegador'));
  if (Notification.permission !== 'granted') throw new Error(t('Permissão de notificação: {permission}', { permission: Notification.permission }));

  // Pages controlled by a service worker (this app is a PWA) can't use
  // `new Notification()` in Chrome/Edge — it throws "Illegal constructor".
  // Route through the SW registration instead when one is active.
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      await reg.showNotification(title, options);
      return;
    }
  }
  new Notification(title, options);
}
