import { LocalNotifications } from '@capacitor/local-notifications';
import { t } from './i18n';

// Lembretes de água do app Android, agendados no próprio aparelho (funcionam
// com o app fechado). O PWA usa push do servidor (send-reminders), que não
// chega na WebView; os demais avisos do servidor dependem de FCM, ainda não feito.
// Mantenha em sincronia com WATER_REMINDER_TIMES em components/ReminderScheduler.jsx
// e em supabase/functions/send-reminders/index.ts.
export const WATER_TIMES = ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00'];
const BASE_ID = 9100;
const ids = () => WATER_TIMES.map((_, i) => ({ id: BASE_ID + i }));

// 'granted' | 'denied'. Pergunta só se ainda não foi respondida.
export async function requestNativeNotificationPermission() {
  try {
    let { display } = await LocalNotifications.checkPermissions();
    if (display === 'prompt' || display === 'prompt-with-rationale') ({ display } = await LocalNotifications.requestPermissions());
    return display === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

// Só lê, nunca pergunta: 'default' (ainda não respondida) | 'granted' | 'denied'.
// Sem o plugin: 'unsupported'.
export async function getNativeNotificationPermission() {
  try {
    const { display } = await LocalNotifications.checkPermissions();
    if (display === 'granted') return 'granted';
    if (display === 'denied') return 'denied';
    return 'default';
  } catch {
    return 'unsupported';
  }
}

export async function cancelNativeWaterReminders() {
  try { await LocalNotifications.cancel({ notifications: ids() }); } catch { /* sem o plugin */ }
}

// Repete todo dia nos horários da água. Cancela e agenda de novo, então é
// seguro chamar a cada abertura do app (também reflete a troca de idioma).
export async function scheduleNativeWaterReminders(times = WATER_TIMES) {
  await cancelNativeWaterReminders();
  const notifications = times.map((time) => {
    const i = WATER_TIMES.indexOf(time);
    const [hour, minute] = time.split(':').map(Number);
    return {
      id: BASE_ID + i,
      title: t('💧 Hora de beber água'),
      body: t('Beba um copo de água e registre no app.'),
      // Inexata: o padrão do plugin é alarme exato, que faz o Android abrir a tela
      // "Alarmes e lembretes" pedindo uma permissão que o app não declara (e não precisa).
      isExactNotification: false,
      extra: { tag: 'water-local' }, // o toque abre a tela de Água
      schedule: { on: { hour, minute }, allowWhileIdle: true },
    };
  });
  await LocalNotifications.schedule({ notifications });
}

// Notificação imediata (teste, recorde, conquista, água no treino). A tag vai em
// extra: o toque abre a tela do assunto (nativePush.js), como no service worker.
export async function sendNativeNotification(title, options = {}) {
  const permission = await requestNativeNotificationPermission();
  if (permission !== 'granted') throw new Error(t('Permissão de notificação: {permission}', { permission }));
  await LocalNotifications.schedule({
    notifications: [{
      id: 9000 + Math.floor(Math.random() * 99), title, body: options.body || '', isExactNotification: false,
      ...(options.tag ? { extra: { tag: options.tag } } : {}),
    }],
  });
}

// Lembretes de suplementos e medicamentos: um aviso diário por horário de cada
// item, agendado no aparelho (funciona com o app fechado). Ids próprios, fora da
// faixa da água (9100+). Cancela os antigos e agenda de novo a cada mudança.
const SUPP_BASE_ID = 9300;
const SUPP_MAX = 400; // vai até 9699: a partir de 9700 são os outros lembretes

async function cancelNativeSupplementReminders() {
  try {
    const { notifications } = await LocalNotifications.getPending();
    const mine = (notifications || []).filter(n => n.id >= SUPP_BASE_ID && n.id < SUPP_BASE_ID + SUPP_MAX).map(n => ({ id: n.id }));
    if (mine.length) await LocalNotifications.cancel({ notifications: mine });
  } catch { /* sem o plugin */ }
}

export async function scheduleNativeSupplementReminders(items = []) {
  await cancelNativeSupplementReminders();
  const notifications = [];
  for (const item of items) {
    for (const time of item.times || []) {
      if (notifications.length >= SUPP_MAX) break;
      const [hour, minute] = time.split(':').map(Number);
      notifications.push({
        id: SUPP_BASE_ID + notifications.length,
        title: t('💊 Hora de tomar {name}', { name: item.name }),
        body: item.dose ? t('Dose: {dose}. Marque como tomado no app.', { dose: item.dose }) : t('Marque como tomado no app.'),
        isExactNotification: false,
        extra: { tag: `supp-${item.id}` }, // o toque abre a tela de Suplementos (lib/pushTarget.js)
        schedule: { on: { hour, minute }, allowWhileIdle: true },
      });
    }
  }
  if (notifications.length) await LocalNotifications.schedule({ notifications });
}

export { cancelNativeSupplementReminders };

// Lembrete semanal da aplicação do injetável (Mounjaro e similares): no dia da semana
// e horário combinados. weekday: 0 = domingo (Date.getDay); o plugin usa 1 = domingo.
const INJECTION_ID = 9700;

export async function cancelNativeInjectionReminder() {
  try { await LocalNotifications.cancel({ notifications: [{ id: INJECTION_ID }] }); } catch { /* sem o plugin */ }
}

export async function scheduleNativeInjectionReminder({ weekday, time, name }) {
  await cancelNativeInjectionReminder();
  const [hour, minute] = String(time).split(':').map(Number);
  if (!Number.isInteger(weekday) || !Number.isInteger(hour) || !Number.isInteger(minute)) return;
  await LocalNotifications.schedule({
    notifications: [{
      id: INJECTION_ID,
      title: t('💉 Dia da aplicação'),
      body: t('Hoje é dia de aplicar {name}. Registre a dose no app.', { name: name || t('seu injetável') }),
      isExactNotification: false,
      extra: { tag: 'injection-weekly' }, // o toque abre a tela de Suplementos
      schedule: { on: { weekday: weekday + 1, hour, minute }, allowWhileIdle: true },
    }],
  });
}

// Lembrete diário de respiração, no horário escolhido na pessoa (id próprio).
const BREATH_ID = 9800;

export async function cancelNativeBreathingReminder() {
  try { await LocalNotifications.cancel({ notifications: [{ id: BREATH_ID }] }); } catch { /* sem o plugin */ }
}

export async function scheduleNativeBreathingReminder(time) {
  await cancelNativeBreathingReminder();
  const [hour, minute] = String(time).split(':').map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return;
  await LocalNotifications.schedule({
    notifications: [{
      id: BREATH_ID,
      title: t('🧘 Hora de respirar'),
      body: t('Três minutos de respiração guiada para desacelerar.'),
      isExactNotification: false,
      extra: { tag: 'breath-reminder' }, // o toque abre Dashboard → Corpo
      schedule: { on: { hour, minute }, allowWhileIdle: true },
    }],
  });
}

// Lembrete diário de descanso, antes da hora de dormir (id próprio).
const SLEEP_ID = 9850;

export async function cancelNativeSleepReminder() {
  try { await LocalNotifications.cancel({ notifications: [{ id: SLEEP_ID }] }); } catch { /* sem o plugin */ }
}

export async function scheduleNativeSleepReminder(time) {
  await cancelNativeSleepReminder();
  const [hour, minute] = String(time).split(':').map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return;
  await LocalNotifications.schedule({
    notifications: [{
      id: SLEEP_ID,
      title: t('😴 Hora de descansar'),
      body: t('Guarde o celular e comece a desacelerar: seu corpo se recupera dormindo.'),
      isExactNotification: false,
      extra: { tag: 'sleep-winddown' }, // o toque abre Dashboard → Corpo
      schedule: { on: { hour, minute }, allowWhileIdle: true },
    }],
  });
}

// Registro do sono: primeiro aviso do dia, na hora de acordar (id próprio).
const SLEEP_LOG_ID = 9851;

export async function cancelNativeSleepLogReminder() {
  try { await LocalNotifications.cancel({ notifications: [{ id: SLEEP_LOG_ID }] }); } catch { /* sem o plugin */ }
}

export async function scheduleNativeSleepLogReminder(time) {
  await cancelNativeSleepLogReminder();
  const [hour, minute] = String(time).split(':').map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return;
  await LocalNotifications.schedule({
    notifications: [{
      id: SLEEP_LOG_ID,
      title: t('🌅 Bom dia! Como foi a sua noite?'),
      body: t('Registre quanto você dormiu em 10 segundos: isso ajusta a dica de recuperação de hoje.'),
      isExactNotification: false,
      extra: { tag: 'sleep-log' }, // o toque abre Dashboard → Corpo
      schedule: { on: { hour, minute }, allowWhileIdle: true },
    }],
  });
}

// Aviso único de "meta do jejum batida", no horário em que a meta termina.
const FASTING_ID = 9900;

export async function cancelNativeFastingReminder() {
  try { await LocalNotifications.cancel({ notifications: [{ id: FASTING_ID }] }); } catch { /* sem o plugin */ }
}

export async function scheduleNativeFastingReminder(goalAtMs) {
  await cancelNativeFastingReminder();
  if (!(goalAtMs > Date.now() + 1000)) return;
  await LocalNotifications.schedule({
    notifications: [{
      id: FASTING_ID,
      title: t('⏱️ Meta do jejum batida'),
      body: t('Você chegou ao fim da meta. Quando quiser, encerre o jejum no app.'),
      isExactNotification: false,
      extra: { tag: 'fasting-goal' }, // o toque abre Nutrição, onde fica o jejum
      schedule: { at: new Date(goalAtMs), allowWhileIdle: true },
    }],
  });
}
