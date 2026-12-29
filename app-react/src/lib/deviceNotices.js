import { LocalNotifications } from '@capacitor/local-notifications';
import { isNative } from './native';
import { unregisterNativePush } from './nativePush';
import { releaseBrowserPush } from './pushSubscriptions';

// Avisos presos ao aparelho e que são da conta: lembretes agendados (com nome de
// suplemento e medicamento), o que já está na barra e a inscrição de push. Na
// saída tudo isso sai, para quem usar o aparelho depois não receber nada.

// A saída não pode travar esperando rede ou plugin.
const RELEASE_TIMEOUT_MS = 4000;

async function cancelLocalNotifications() {
  try {
    const { notifications } = await LocalNotifications.getPending();
    if (notifications?.length) await LocalNotifications.cancel({ notifications: notifications.map(n => ({ id: n.id })) });
    await LocalNotifications.removeAllDeliveredNotifications();
  } catch (err) {
    console.error('cancelLocalNotifications:', err);
  }
}

async function release() {
  if (!isNative()) return releaseBrowserPush();
  await cancelLocalNotifications();
  return unregisterNativePush();
}

export function releaseDeviceNotices() {
  let timer;
  const limit = new Promise(resolve => { timer = setTimeout(resolve, RELEASE_TIMEOUT_MS); });
  return Promise.race([release(), limit])
    .catch(err => console.error('releaseDeviceNotices:', err))
    .finally(() => clearTimeout(timer));
}
