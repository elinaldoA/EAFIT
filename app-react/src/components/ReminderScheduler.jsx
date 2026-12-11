import { useEffect, useMemo, useRef, useState } from 'react';
import { todayDate, waterStorageKey, getWaterGoalLiters } from '../data/treinoData';
import { useAuth } from '../context/useAuth';
import { sendNotification, isNotifyEnabled } from '../lib/notifications';
import { isPushSupported } from '../lib/pushSubscriptions';
import { isNative } from '../lib/native';
import { scheduleNativeWaterReminders, cancelNativeWaterReminders, scheduleNativeSupplementReminders, cancelNativeSupplementReminders, scheduleNativeFastingReminder, cancelNativeFastingReminder, scheduleNativeBreathingReminder, cancelNativeBreathingReminder, scheduleNativeInjectionReminder, cancelNativeInjectionReminder, scheduleNativeSleepReminder, cancelNativeSleepReminder, scheduleNativeSleepLogReminder, cancelNativeSleepLogReminder } from '../lib/nativeReminders';
import { readCachedFast } from '../lib/fasting';
import { readCachedInjection } from '../lib/injections';
import { addDays } from '../lib/pause';
import { practicedOn, breathAtOf } from '../lib/breathing';
import { readCachedSupplements, fetchSupplementLogs, takenSet } from '../lib/supplements';
import { bedAtOf, wakeAtOf, windDownTime, fetchSleep } from '../lib/sleep';
import { registerNativePush, getStoredFcmToken } from '../lib/nativePush';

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
  const { user, updateProfile } = useAuth();
  const waterNotifiedRef = useRef(new Set());
  // Ligar/desligar as notificações no aparelho (Perfil) reagenda tudo na hora.
  const [remindersOn, setRemindersOn] = useState(() => localStorage.getItem('reminders_enabled') === 'true');
  const [remindersTick, setRemindersTick] = useState(0);
  useEffect(() => {
    const sync = () => { setRemindersOn(localStorage.getItem('reminders_enabled') === 'true'); setRemindersTick(n => n + 1); };
    window.addEventListener('reminders-changed', sync);
    return () => window.removeEventListener('reminders-changed', sync);
  }, []);
  // Navegador com push ativo: sono e respiração chegam pelo servidor (send-reminders),
  // mesmo com o app fechado; o aviso local ficaria duplicado.
  const [webPush, setWebPush] = useState(false);
  useEffect(() => {
    if (isNative() || !isPushSupported() || !remindersOn) { setWebPush(false); return undefined; }
    let alive = true;
    navigator.serviceWorker.ready
      .then(reg => reg.pushManager.getSubscription())
      .then(sub => alive && setWebPush(!!sub))
      .catch(() => alive && setWebPush(false));
    return () => { alive = false; };
  }, [remindersOn, remindersTick]);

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
  // Registro que falhou: tenta de novo quando a rede volta ou o app volta à frente.
  const [retryTick, setRetryTick] = useState(0);
  useEffect(() => {
    if (!isNative()) return undefined;
    const retry = () => {
      if (document.visibilityState === 'visible' && !getStoredFcmToken()) setRetryTick(n => n + 1);
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, []);
  useEffect(() => {
    if (!isNative() || !userId) return;
    (async () => {
      if (localStorage.getItem('reminders_enabled') !== 'true') { await cancelNativeWaterReminders(); return; }
      const before = getStoredFcmToken();
      const token = await registerNativePush();
      if ((token || '') !== before) setRemindersTick(n => n + 1); // sono e respiração: troca entre FCM e local
      if (token || !waterOn) await cancelNativeWaterReminders();
      else await scheduleNativeWaterReminders(waterTimesFor(readWaterPrefs({ waterFrom, waterTo })).filter(time => !isQuietAt({ quietFrom, quietTo }, time)));
    })().catch(err => console.error('lembretes no app:', err));
  }, [userId, waterOn, waterFrom, waterTo, quietFrom, quietTo, remindersOn, retryTick]);

  // Suplementos e medicamentos: a lista ativa fica em cópia local (lib/supplements.js)
  // e é relida quando o card muda algo. No app Android os avisos são agendados no
  // aparelho; no navegador disparam com o app aberto, no horário, se a dose ainda
  // não foi marcada como tomada. Os horários são escolhidos pela pessoa, então o
  // horário silencioso não os esconde.
  const suppsOn = isNotifyEnabled(user?.user_metadata, 'notifySupplements');
  const [cachedSupps, setSupps] = useState(readCachedSupplements);
  const supps = useMemo(() => (suppsOn ? cachedSupps : []), [suppsOn, cachedSupps]);
  useEffect(() => {
    const reload = () => setSupps(readCachedSupplements());
    window.addEventListener('supplements-changed', reload);
    return () => window.removeEventListener('supplements-changed', reload);
  }, []);

  useEffect(() => {
    if (!isNative() || !userId) return;
    (async () => {
      if (localStorage.getItem('reminders_enabled') !== 'true') { await cancelNativeSupplementReminders(); return; }
      await scheduleNativeSupplementReminders(supps);
    })().catch(err => console.error('lembretes de suplementos:', err));
  }, [userId, supps, remindersOn]);

  const suppNotifiedRef = useRef(new Set());
  useEffect(() => {
    if (isNative() || !userId || !supps.length) return undefined;
    let busy = false;
    async function check() {
      if (busy || localStorage.getItem('reminders_enabled') !== 'true') return;
      const now = new Date();
      const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const due = supps.filter(s => s.times.includes(current) && !suppNotifiedRef.current.has(`${todayDate()}|${s.id}|${current}`));
      if (!due.length) return;
      busy = true;
      try {
        const taken = takenSet(await fetchSupplementLogs(userId, todayDate()).catch(() => []));
        for (const s of due) {
          suppNotifiedRef.current.add(`${todayDate()}|${s.id}|${current}`);
          if (taken.has(`${s.id}|${todayDate()}|${current}`)) continue;
          sendNotification(t('💊 Hora de tomar {name}', { name: s.name }), {
            body: s.dose ? t('Dose: {dose}. Marque como tomado no app.', { dose: s.dose }) : t('Marque como tomado no app.'),
            tag: `supp-${todayDate()}-${s.id}-${current}`,
          }).catch(err => console.error('sendNotification:', err));
        }
      } finally {
        busy = false;
      }
    }
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [userId, supps]);

  // Jejum: aviso quando a meta chega. Android: agendado no aparelho (app fechado);
  // navegador: dispara com o app aberto, uma vez por jejum.
  const fastOn = isNotifyEnabled(user?.user_metadata, 'notifyFasting');
  const [cachedFast, setFast] = useState(readCachedFast);
  const fast = fastOn ? cachedFast : null;
  useEffect(() => {
    const reload = () => setFast(readCachedFast());
    window.addEventListener('fasting-changed', reload);
    return () => window.removeEventListener('fasting-changed', reload);
  }, []);

  useEffect(() => {
    if (!isNative() || !userId) return;
    (async () => {
      if (!fast || localStorage.getItem('reminders_enabled') !== 'true') { await cancelNativeFastingReminder(); return; }
      await scheduleNativeFastingReminder(fast.goalAt);
    })().catch(err => console.error('lembrete do jejum:', err));
  }, [userId, fast, remindersOn]);

  // Respiração e descanso: horários escolhidos em Perfil → Notificações, gravados na conta
  // (breathAt e sleepBedAt) para o servidor mandar o push com o app fechado. Android: com
  // FCM, o aviso vem do servidor; sem FCM, fica agendado no aparelho. Navegador: com push,
  // vem do servidor; sem push, dispara com o app aberto, uma vez por dia.
  // A cópia no aparelho (breath_prefs/sleep_prefs) vale até a conta ter o horário.
  const meta = user?.user_metadata;
  const [, setPrefsTick] = useState(0);
  useEffect(() => {
    const reload = () => setPrefsTick(n => n + 1);
    window.addEventListener('breathing-changed', reload);
    window.addEventListener('sleep-changed', reload);
    return () => {
      window.removeEventListener('breathing-changed', reload);
      window.removeEventListener('sleep-changed', reload);
    };
  }, []);
  // Quem escolheu o horário antes de ele ir para a conta: leva a cópia do aparelho para lá
  // (uma vez), para o servidor avisar no mesmo horário.
  const migratedRef = useRef('');
  useEffect(() => {
    if (!userId || !meta || !updateProfile || migratedRef.current === userId) return;
    migratedRef.current = userId;
    const fields = {};
    if (meta.sleepBedAt === undefined && localStorage.getItem('sleep_prefs')) fields.sleepBedAt = bedAtOf(meta);
    if (meta.breathAt === undefined && localStorage.getItem('breath_prefs')) fields.breathAt = breathAtOf(meta);
    if (Object.keys(fields).length) Promise.resolve(updateProfile(fields)).catch(() => {});
  }, [userId, meta, updateProfile]);
  const breathAt = isNotifyEnabled(meta, 'notifyBreathing') ? breathAtOf(meta) : null;
  const windDownAt = isNotifyEnabled(meta, 'notifySleep') ? windDownTime(bedAtOf(meta)) : null;
  const sleepLogAt = isNotifyEnabled(meta, 'notifySleep') ? wakeAtOf(meta) : null;

  useEffect(() => {
    if (!isNative() || !userId) return;
    (async () => {
      // O token é renovado pelo efeito da água acima (e ao ligar os avisos, que avisa aqui).
      const fcm = remindersOn ? getStoredFcmToken() : null;
      if (!remindersOn || fcm || !breathAt) await cancelNativeBreathingReminder();
      else await scheduleNativeBreathingReminder(breathAt);
      if (!remindersOn || fcm || !windDownAt) await cancelNativeSleepReminder();
      else await scheduleNativeSleepReminder(windDownAt);
      if (!remindersOn || fcm || !sleepLogAt) await cancelNativeSleepLogReminder();
      else await scheduleNativeSleepLogReminder(sleepLogAt);
    })().catch(err => console.error('lembretes de sono e respiração:', err));
  }, [userId, breathAt, windDownAt, sleepLogAt, remindersOn, remindersTick]);

  // Injetável semanal: lembrete no dia da semana e horário combinados. Android: agendado
  // semanalmente no aparelho; navegador: dispara com o app aberto, uma vez no dia, e só se
  // ainda não houve aplicação nos últimos 3 dias.
  const [cachedInjection, setInjection] = useState(readCachedInjection);
  const injection = suppsOn ? cachedInjection : null;
  useEffect(() => {
    const reload = () => setInjection(readCachedInjection());
    window.addEventListener('injection-changed', reload);
    return () => window.removeEventListener('injection-changed', reload);
  }, []);

  useEffect(() => {
    if (!isNative() || !userId) return;
    (async () => {
      if (!injection || localStorage.getItem('reminders_enabled') !== 'true') { await cancelNativeInjectionReminder(); return; }
      await scheduleNativeInjectionReminder(injection);
    })().catch(err => console.error('lembrete do injetável:', err));
  }, [userId, injection, remindersOn]);

  const injectionNotifiedRef = useRef('');
  useEffect(() => {
    if (isNative() || !userId || !injection) return undefined;
    function check() {
      if (localStorage.getItem('reminders_enabled') !== 'true') return;
      const now = new Date();
      const today = todayDate();
      const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (now.getDay() !== injection.weekday || current !== injection.time || injectionNotifiedRef.current === today) return;
      injectionNotifiedRef.current = today;
      if (injection.lastDose && injection.lastDose >= addDays(today, -2)) return;
      sendNotification(t('💉 Dia da aplicação'), {
        body: t('Hoje é dia de aplicar {name}. Registre a dose no app.', { name: injection.name || t('seu injetável') }),
        tag: `injection-${today}`,
      }).catch(err => console.error('sendNotification:', err));
    }
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [userId, injection]);

  const sleepNotifiedRef = useRef('');
  useEffect(() => {
    if (isNative() || !userId || !windDownAt || !remindersOn || webPush) return undefined;
    function check() {
      const now = new Date();
      const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (current !== windDownAt || sleepNotifiedRef.current === todayDate()) return;
      sleepNotifiedRef.current = todayDate();
      sendNotification(t('😴 Hora de descansar'), {
        body: t('Guarde o celular e comece a desacelerar: seu corpo se recupera dormindo.'),
        tag: `sleep-${todayDate()}`,
      }).catch(err => console.error('sendNotification:', err));
    }
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [userId, windDownAt, remindersOn, webPush]);

  // Registro do sono (navegador sem push): primeiro aviso do dia, só se a noite ainda não foi registrada.
  const sleepLogNotifiedRef = useRef('');
  useEffect(() => {
    if (isNative() || !userId || !sleepLogAt || !remindersOn || webPush) return undefined;
    async function check() {
      const now = new Date();
      const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const today = todayDate();
      if (current !== sleepLogAt || sleepLogNotifiedRef.current === today) return;
      sleepLogNotifiedRef.current = today;
      const rows = await fetchSleep(userId, today).catch(() => []);
      if (rows.some(r => r.sleep_date === today)) return;
      await sendNotification(t('🌅 Bom dia! Como foi a sua noite?'), {
        body: t('Registre quanto você dormiu em 10 segundos: isso ajusta a dica de recuperação de hoje.'),
        tag: `sleep-log-${today}`,
      });
    }
    const run = () => check().catch(err => console.error('sendNotification:', err));
    run();
    const id = setInterval(run, 30000);
    return () => clearInterval(id);
  }, [userId, sleepLogAt, remindersOn, webPush]);

  const breathNotifiedRef = useRef('');
  useEffect(() => {
    if (isNative() || !userId || !breathAt || !remindersOn || webPush) return undefined;
    function check() {
      const now = new Date();
      const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (current !== breathAt || breathNotifiedRef.current === todayDate() || practicedOn(todayDate())) return;
      breathNotifiedRef.current = todayDate();
      sendNotification(t('🧘 Hora de respirar'), {
        body: t('Três minutos de respiração guiada para desacelerar.'),
        tag: `breath-${todayDate()}`,
      }).catch(err => console.error('sendNotification:', err));
    }
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [userId, breathAt, remindersOn, webPush]);

  const fastNotifiedRef = useRef(new Set());
  useEffect(() => {
    if (isNative() || !userId || !fast) return undefined;
    function check() {
      if (localStorage.getItem('reminders_enabled') !== 'true') return;
      if (Date.now() < fast.goalAt || fastNotifiedRef.current.has(fast.id)) return;
      // Só avisa se a meta acabou de chegar (até 15 min): quem abre o app horas depois já viu na tela.
      fastNotifiedRef.current.add(fast.id);
      if (Date.now() - fast.goalAt > 15 * 60000) return;
      sendNotification(t('⏱️ Meta do jejum batida'), {
        body: t('Você chegou ao fim da meta. Quando quiser, encerre o jejum no app.'),
        tag: `fasting-${fast.id}`,
      }).catch(err => console.error('sendNotification:', err));
    }
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [userId, fast]);

  return null;
}
