import { useEffect, useRef } from 'react';
import { todayDate, waterStorageKey, getWaterGoalLiters } from '../data/treinoData';
import { useAuth } from '../context/useAuth';
import { sendNotification, isNotifyEnabled } from '../lib/notifications';
import { isPushSupported } from '../lib/pushSubscriptions';
import { isNative } from '../lib/native';
import { scheduleNativeWaterReminders, cancelNativeWaterReminders } from '../lib/nativeReminders';
import { registerNativePush } from '../lib/nativePush';

import { t } from '../lib/i18n';
import { isQuietAt } from '../lib/quietHours';
import { WATER_REMINDER_TIMES, readWaterPrefs, shouldRemindWater, waterTimesFor, trainedOn, effectiveWaterGoalMl } from '../lib/waterPlus';
// Mantenha em sincronia com WATER_REMINDER_TIMES em
// supabase/functions/send-reminders/index.ts — duplicado de propósito porque
// este bundle (Vite) e a Edge Function (Deno) não compartilham módulos, mas
// os dois precisam disparar no mesmo horário.

// Fires periodic browser notifications for water reminders while the tab
// stays open. Skips checks entirely when the user has an active push
// subscription — the send-reminders Edge Function already covers those
// server-side (with different notification tags), so running both here
// would show duplicates. Kept as the fallback for users without push
// enabled, since nothing fires here once the app/tab is fully closed.
export default function ReminderScheduler() {
  const { user } = useAuth();
  const waterNotifiedRef = useRef(new Set());

  useEffect(() => {
    // App Android: o push vem do FCM (efeito abaixo).
    if (isNative()) return undefined;

    let cancelled = false;
    let pushActive = false;

    function checkReminders() {
      if (pushActive) return;
      if (localStorage.getItem('reminders_enabled') !== 'true') return;

      const now = new Date();
      const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      if (WATER_REMINDER_TIMES.includes(current) && !waterNotifiedRef.current.has(current)
        && !isQuietAt(user?.user_metadata, current)
        && isNotifyEnabled(user?.user_metadata, 'notifyWater')) {
        waterNotifiedRef.current.add(current);
        const prefs = readWaterPrefs(user?.user_metadata);
        const goalMl = effectiveWaterGoalMl(getWaterGoalLiters(user) * 1000, prefs, trainedOn(todayDate()));
        const currentMl = parseInt(localStorage.getItem(waterStorageKey()), 10) || 0;
        if (shouldRemindWater(current, currentMl, goalMl, prefs)) {
          sendNotification(t('💧 Hora de beber água'), {
            body: t('Você bebeu {v1}L de {v2}L hoje.', { v1: (currentMl / 1000).toFixed(1), v2: (goalMl / 1000).toFixed(1) }),
            tag: `water-${todayDate()}-${current}`,
          }).catch(err => console.error('sendNotification:', err));
        }
      }
    }

    async function init() {
      if (isPushSupported()) {
        try {
          const reg = await navigator.serviceWorker.ready;
          pushActive = !!(await reg.pushManager.getSubscription());
        } catch {
          // Falha ao checar a subscription: mantém o fallback client-side ligado.
        }
      }
      if (!cancelled) checkReminders();
    }

    init();
    const id = setInterval(checkReminders, 30000);
    return () => { cancelled = true; clearInterval(id); };
  }, [user]);

  // App Android: a cada abertura (e quando a preferência de água muda) renova o
  // token do FCM na conta, que o servidor usa para todos os avisos, água
  // inclusive. Sem FCM, a água cai nos lembretes agendados no aparelho.
  const userId = user?.id;
  const waterOn = isNotifyEnabled(user?.user_metadata, 'notifyWater');
  const waterFrom = user?.user_metadata?.waterFrom;
  const waterTo = user?.user_metadata?.waterTo;
  const quietFrom = user?.user_metadata?.quietFrom;
  const quietTo = user?.user_metadata?.quietTo;
  useEffect(() => {
    if (!isNative() || !userId) return;
    (async () => {
      if (localStorage.getItem('reminders_enabled') !== 'true') { await cancelNativeWaterReminders(); return; }
      const token = await registerNativePush();
      if (token || !waterOn) await cancelNativeWaterReminders();
      else await scheduleNativeWaterReminders(waterTimesFor(readWaterPrefs({ waterFrom, waterTo })).filter(time => !isQuietAt({ quietFrom, quietTo }, time)));
    })().catch(err => console.error('lembretes no app:', err));
  }, [userId, waterOn, waterFrom, waterTo, quietFrom, quietTo]);

  return null;
}
