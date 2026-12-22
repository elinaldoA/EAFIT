import { t } from './i18n';
import { isNative } from './native';
import { getNativeNotificationPermission, requestNativeNotificationPermission, sendNativeNotification } from './nativeReminders';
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

// Estado da permissão sem pedir: 'default' | 'granted' | 'denied' | 'unsupported'.
// No app Android consulta o plugin de notificações locais; na web, a API Notification.
export async function getNotificationPermission() {
  if (isNative()) return getNativeNotificationPermission();
  return isNotificationSupported() ? Notification.permission : 'unsupported';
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
//   all   = tudo (todos os avisos, sem escolha por aviso)
//   basic = só o essencial (BASIC_NOTIFY_KEYS)
//   none  = nenhum aviso automático
// Mantenha em sincronia com supabase/functions/_shared/notifyLevel.ts (Deno e Vite não
// compartilham módulos; notifyLevel.test.js garante o mesmo resultado).
export const NOTIFY_LEVELS = ['all', 'basic', 'none'];
export const BASIC_NOTIFY_KEYS = [
  'notifyEngagement', 'notifyStreakRisk', 'notifyWater', 'notifyDiscomfortFollowup',
  'notifySupplements', 'notifyClasses', 'notifyWorkoutWater',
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

// O aviso pode sair? Decide o nível da central ("tudo" é tudo, sem escolha por
// aviso). O e-mail não é notificação do aparelho: segue a sua própria opção.
export function isNotifyEnabled(meta, key) {
  if (key === 'notifyEmail') return meta?.notifyEmail !== false;
  return levelAllows(notifyLevelOf(meta), key);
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
