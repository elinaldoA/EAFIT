import { useCallback, useEffect, useState } from 'react';
import { isNative } from '../lib/native';
import { getNotificationPermission, isNotificationSupported } from '../lib/notifications';

// Permissão de notificação sem pedir. Na web é lida na hora, a cada render
// (Notification.permission é síncrona). No app Android vem do plugin, de forma
// assíncrona: até chegar, vale 'unknown' (nada é oferecido). refresh() relê.
export function useNotificationPermission() {
  const native = isNative();
  const [nativePerm, setNativePerm] = useState('unknown');

  const refresh = useCallback(async () => {
    if (!native) return;
    setNativePerm(await getNotificationPermission());
  }, [native]);

  useEffect(() => {
    if (!native) return undefined;
    let active = true;
    getNotificationPermission().then(p => { if (active) setNativePerm(p); });
    return () => { active = false; };
  }, [native]);

  if (native) return [nativePerm, refresh];
  return [isNotificationSupported() ? Notification.permission : 'unsupported', refresh];
}
