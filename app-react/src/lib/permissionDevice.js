import { isNative } from './native';
import { BackgroundGeolocation } from './nativeGeo';
import { StepSensor } from './stepSensor';
import { primerMode, readAnsweredAt } from './permissionPrimer';

// Conversa com o aparelho para a tela explicativa de permissões (ver permissionPrimer.js).
// checkPermissions/requestPermissions vêm da classe base do Capacitor: os plugins de GPS
// e de passos declaram suas permissões em Java.

// Android 9 ou anterior não tem a permissão de atividade física (não há pedido).
export function androidMajor(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  const m = /Android\s+(\d+)/i.exec(ua || '');
  return m ? Number(m[1]) : null;
}

export async function getPermissionState(kind) {
  try {
    if (isNative()) {
      if (kind === 'location') return (await BackgroundGeolocation.checkPermissions()).location || 'unsupported';
      if (kind === 'activity') {
        const v = androidMajor();
        if (v != null && v < 10) return 'granted';
        return (await StepSensor.checkPermissions()).activity || 'unsupported';
      }
      return 'unsupported';
    }
    // Navegador: só a localização tem pergunta própria (a atividade usa o acelerômetro).
    if (kind === 'location' && typeof navigator !== 'undefined' && navigator.geolocation && navigator.permissions?.query) {
      const { state } = await navigator.permissions.query({ name: 'geolocation' });
      // Negada no navegador não tem como reabrir daqui: a corrida já explica o motivo.
      return state === 'denied' ? 'unsupported' : state;
    }
  } catch { /* sem o plugin ou sem a Permissions API */ }
  return 'unsupported';
}

// Dos tipos pedidos, os que merecem explicação agora: [{ kind, mode }].
export async function primerItems(kinds, now = Date.now()) {
  const states = await Promise.all(kinds.map(getPermissionState));
  return kinds
    .map((kind, i) => ({ kind, mode: primerMode(states[i], readAnsweredAt(kind), now) }))
    .filter(it => it.mode);
}

// Dispara o pedido nativo. Quem chama já mostrou a explicação.
export async function requestPermission(kind) {
  try {
    if (isNative()) {
      if (kind === 'location') await BackgroundGeolocation.requestPermissions();
      else if (kind === 'activity') await StepSensor.requestPermissions();
    } else if (kind === 'location' && navigator.geolocation) {
      // No navegador o pedido sai da primeira leitura de posição.
      await new Promise(resolve => navigator.geolocation.getCurrentPosition(resolve, resolve, { timeout: 10000 }));
    }
  } catch { /* negada ou sem plugin: o estado é lido de novo depois */ }
}

export async function openAppSettings() {
  try { await BackgroundGeolocation.openSettings(); } catch { /* sem o plugin */ }
}
