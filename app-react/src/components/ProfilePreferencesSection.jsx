import { isNative } from '../lib/native';
import { getPushStatus, getLastPushFailure } from '../lib/nativePush';
import { isReminderSupported, isIosSafariNotInstalled, sendNotification, isNotifyEnabled, notifyLevelOf } from '../lib/notifications';
import { exportSummaryCSV, exportBackupJSON, printReport } from '../lib/exportData';
import { exportDiaryCSV } from '../lib/nutritionExport';
import { todayDate } from '../data/treinoData';
import { useEffect, useState } from 'react';
import { getCoachPrefs, saveCoachPrefs, coachSample, coachStop } from '../lib/coach';
import { listPtVoices } from '../lib/voice';

import { t } from '../lib/i18n';
import { friendlyError } from '../lib/friendlyError';
import { readQuiet } from '../lib/quietHours';
import { readSleepPrefs, saveSleepPrefs, windDownTime, bedAtOf, wakeAtOf } from '../lib/sleep';
import { readPrefs as readBreathPrefs, savePrefs as saveBreathPrefs, breathAtOf } from '../lib/breathing';
// Chaves individuais antigas (um checkbox por aviso). A central de notificações
// substituiu os checkboxes: ao escolher um nível, elas são apagadas da conta.
const LEGACY_NOTIFY_KEYS = [
  'notifyEngagement', 'notifyStreakRisk', 'notifyInactivity', 'notifyWeeklySummary', 'notifyWeightUpdate',
  'notifyRecords', 'notifyDiscomfortFollowup', 'notifyWater', 'notifyMeals', 'notifyProteinGoal',
  'notifyNutritionSummary', 'notifyWorkoutWater',
];

// Central de notificações: três níveis, gravados em user_metadata.notifyLevel.
const LEVELS = [
  { key: 'all', icon: '🔔', label: t('Notificar tudo') },
  { key: 'basic', icon: '🔕', label: t('Notificação básica') },
  { key: 'none', icon: '🚫', label: t('Nenhuma') },
];

// Cada módulo recebe avisos diferentes, então a explicação dos níveis muda com ele.
const NO_ALERTS_SPORT = t('Nenhum aviso automático: nem lembretes, nem incentivos. E-mails seguem a opção mais abaixo.');
const LEVEL_HINTS = {
  musculacao: {
    all: t('Todos os avisos: treino, sequência, água, refeições, proteína, resumos, peso, recordes, suplementos, sono, respiração, jejum, amigos e avisos do seu personal.'),
    basic: t('Só o essencial: treino do dia, sequência em risco, água, suplementos e injetável, desconforto e avisos do seu personal (aulas e mensagens).'),
    none: t('Nenhum aviso automático: nem lembretes, nem incentivos, nem avisos do personal. E-mails seguem a opção mais abaixo.'),
  },
  corrida: {
    all: t('Todos os avisos de corrida: dia de treino do programa, primeira corrida, sequência, meta, volta a correr, resumo da semana e desafios.'),
    basic: t('Só o essencial: dia de treino do programa, primeira corrida, sequência, meta e volta a correr.'),
    none: NO_ALERTS_SPORT,
  },
  caminhada: {
    all: t('Todos os avisos de caminhada: lembrete de caminhar, primeira caminhada, sequência, meta, volta a caminhar, resumo da semana e desafios.'),
    basic: t('Só o essencial: lembrete de caminhar, primeira caminhada, sequência, meta e volta a caminhar.'),
    none: NO_ALERTS_SPORT,
  },
  ciclismo: {
    all: t('Todos os avisos de pedal: lembrete de pedalar, primeiro pedal, sequência, meta, volta a pedalar, resumo da semana e desafios.'),
    basic: t('Só o essencial: lembrete de pedalar, primeiro pedal, sequência, meta e volta a pedalar.'),
    none: NO_ALERTS_SPORT,
  },
};

// Escolher "tudo" ou "básica" também liga as notificações neste aparelho (pede a
// permissão e registra o push); "nenhuma" desliga.
function NotificationCenter({ user, updateProfile, toast, remindersEnabled, toggleReminders, sportId }) {
  const level = notifyLevelOf(user.user_metadata);
  async function pick(key) {
    const fields = { notifyLevel: key === 'all' ? null : key };
    for (const k of LEGACY_NOTIFY_KEYS) if (user.user_metadata?.[k] !== undefined) fields[k] = null;
    const { error } = await updateProfile(fields);
    if (error) { toast(`❌ ${friendlyError(error)}`); return; }
    if ((key === 'none') === remindersEnabled && isReminderSupported()) await toggleReminders();
    else toast(t('🔔 Central de notificações atualizada'));
  }
  return (
    <div className="profile-field">
      <span className="profile-field__label" id="notifyLevelLabel">{t('Central de notificações')}</span>
      <div className="measure-chips" role="radiogroup" aria-labelledby="notifyLevelLabel">
        {LEVELS.map(l => (
          <button
            key={l.key} type="button" role="radio" aria-checked={level === l.key}
            className={level === l.key ? 'recap__btn recap__btn--active' : 'recap__btn'}
            onClick={() => level !== l.key && pick(l.key)}
          >{l.icon} {l.label}</button>
        ))}
      </div>
      <span className="profile-field__hint">{(LEVEL_HINTS[sportId] || LEVEL_HINTS.musculacao)[level]}</span>
    </div>
  );
}

// Horário de um lembrete (sono, respiração). Salva ao escolher: no Android o seletor
// de hora é um diálogo e o campo nem sempre perde o foco depois, então o blur não basta.
function TimeField({ id, label, value, hint, onSave }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  function pick(v) {
    setText(v);
    if (/^\d{2}:\d{2}$/.test(v) && v !== value) onSave(v);
  }
  return (
    <div className="profile-field">
      <label className="profile-field__label" htmlFor={id}>{label}</label>
      <input
        id={id} type="time" className="input input--sm" style={{ width: '8.5rem' }}
        value={text} onChange={e => pick(e.target.value)} onBlur={() => !text && setText(value)}
      />
      <span className="profile-field__hint">{hint}</span>
    </div>
  );
}

// Sono e recuperação + respiração e relaxamento: os lembretes moram aqui (Perfil →
// Notificações) e entram no "Notificar tudo"; aqui a pessoa só escolhe o horário.
// O horário vai para a conta (sleepBedAt/breathAt: o servidor manda o push com o app
// fechado) e para o aparelho (lembrete local de quem não tem push).
function WellbeingReminders({ user, updateProfile, toast }) {
  const bedAt = bedAtOf(user.user_metadata);
  const wakeAt = wakeAtOf(user.user_metadata);
  const breathAt = breathAtOf(user.user_metadata);
  async function saveBed(v) {
    saveSleepPrefs({ ...readSleepPrefs(), bedAt: v });
    const { error } = await updateProfile({ sleepBedAt: v });
    toast(error ? `❌ ${friendlyError(error)}` : t('😴 Hora de dormir salva'));
  }
  async function saveWake(v) {
    saveSleepPrefs({ ...readSleepPrefs(), wakeAt: v });
    const { error } = await updateProfile({ sleepWakeAt: v });
    toast(error ? `❌ ${friendlyError(error)}` : t('☀️ Hora de acordar salva'));
  }
  async function saveBreath(v) {
    saveBreathPrefs({ ...readBreathPrefs(), remindAt: v });
    const { error } = await updateProfile({ breathAt: v });
    toast(error ? `❌ ${friendlyError(error)}` : t('🧘 Horário salvo'));
  }
  return (
    <>
      <TimeField
        id="sleepBedAt" label={t('😴 Hora de dormir')} value={bedAt}
        hint={t('O lembrete para descansar chega às {time}, 30 min antes.', { time: windDownTime(bedAt) })}
        onSave={saveBed}
      />
      <TimeField
        id="sleepWakeAt" label={t('☀️ Hora de acordar')} value={wakeAt}
        hint={t('O primeiro aviso do dia chega às {time}, para registrar como foi a noite (não avisa se você já registrou).', { time: wakeAt })}
        onSave={saveWake}
      />
      <TimeField
        id="breathRemindAt" label={t('🧘 Lembrete de respiração')} value={breathAt}
        hint={t('Três minutos de respiração guiada, todo dia neste horário (não avisa se você já respirou no dia).')}
        onSave={saveBreath}
      />
    </>
  );
}

// Não perturbe: das X às Y os lembretes e incentivos automáticos não chegam (a hora final já libera).
function QuietHoursField({ user, updateProfile, toast }) {
  const q = readQuiet(user.user_metadata);
  const md = user.user_metadata || {};
  const from = q ? q.from : (md.quietFrom ?? '');
  const to = q ? q.to : (md.quietTo ?? '');
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const save = fields => updateProfile(fields).then(({ error }) => (error ? toast(`❌ ${friendlyError(error)}`) : toast(t('🌙 Horário silencioso salvo'))));
  const pick = (key, value) => save({ [key]: value === '' ? null : Number(value) });
  return (
    <div className="profile-field">
      <span className="profile-field__label">{t('🌙 Não perturbe')}</span>
      <div className="water-tools__row">
        <label>{t('das')}
          <select className="input input--sm" value={String(from)} onChange={e => pick('quietFrom', e.target.value)}>
            <option value="">{t('Desligado')}</option>
            {hours.map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
          </select>
        </label>
        <label>{t('até as')}
          <select className="input input--sm" value={String(to)} onChange={e => pick('quietTo', e.target.value)}>
            <option value="">{t('Desligado')}</option>
            {hours.map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
          </select>
        </label>
      </div>
      <span className="profile-field__hint">{q ? t('Sem lembretes nem incentivos das {a}h às {b}h. Mensagens do seu personal continuam chegando.', { a: q.from, b: q.to }) : t('Escolha o início e o fim. Atravessa a meia-noite (ex.: das 22:00 até as 07:00).')}</span>
    </div>
  );
}

export function NotificationsSection({ user, updateProfile, toast, remindersEnabled, toggleReminders, running = false, sportId = 'musculacao' }) {
  const level = notifyLevelOf(user.user_metadata);
  return (
    <>
      <NotificationCenter user={user} updateProfile={updateProfile} toast={toast} remindersEnabled={remindersEnabled} toggleReminders={toggleReminders} sportId={sportId} />

      {!isReminderSupported() && (
        <p className="dash-empty">
          {isIosSafariNotInstalled()
            ? t('No iPhone/iPad, notificações só funcionam depois de instalar o app: toque em Compartilhar → "Adicionar à Tela de Início".')
            : t('Notificações não são suportadas neste navegador.')}
        </p>
      )}
      {isReminderSupported() && level !== 'none' && !remindersEnabled && (
        <div className="profile-field">
          <p className="dash-empty">{t('As notificações ainda não estão ativas neste aparelho.')}</p>
          <button type="button" className="btn btn--primary btn--sm" onClick={toggleReminders}>{t('Ativar neste aparelho')}</button>
        </div>
      )}
      {isNative() && remindersEnabled && level !== 'none' && (
        <p className="dash-empty">
          {getPushStatus() === 'active' && t('Avisos no app: ativos neste aparelho.')}
          {getPushStatus() === 'failed' && t('Avisos no app: indisponíveis ({reason}). Só a água chega, pelos lembretes do aparelho.', { reason: getLastPushFailure() })}
          {getPushStatus() === 'unknown' && t('Avisos no app: ainda não registrados. Reabra o app.')}
        </p>
      )}

      {level !== 'none' && (
        <>
          <button
            type="button" className="btn btn--outline btn--sm"
            disabled={!isReminderSupported() || !remindersEnabled}
            onClick={() => sendNotification(t('🔔 Notificação de teste'), { body: t('Se você está vendo isso, está tudo funcionando!') })
              .then(() => toast(t('✅ Notificação enviada')))
              .catch(err => toast(t('❌ Falhou: {message}', { message: err.message })))}
          >{t('Testar notificação')}</button>

          {!running && (
          <div className="profile-field">
            <label className="profile-field__label" htmlFor="trainingHour">{t('Horário em que costumo treinar')}</label>
            <select
              id="trainingHour" className="input input--sm"
              value={user.user_metadata?.trainingHour ?? ''}
              onChange={e => updateProfile({ trainingHour: e.target.value === '' ? null : Number(e.target.value) })
                .then(({ error }) => (error ? toast(`❌ ${friendlyError(error)}`) : toast(t('⏰ Horário salvo'))))}
            >
              <option value="">{t('Sem preferência')}</option>
              {Array.from({ length: 19 }, (_, i) => i + 5).map(h => (
                <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
              ))}
            </select>
            <span className="profile-field__hint">{t('O lembrete de "hoje é dia de treino" chega 1h antes.')}</span>
          </div>
          )}

          {!running && level === 'all' && <WellbeingReminders user={user} updateProfile={updateProfile} toast={toast} />}

          <QuietHoursField user={user} updateProfile={updateProfile} toast={toast} />
        </>
      )}

      {/* E-mail não é notificação do aparelho: tem opção própria, fora da central. */}
      <div className="profile-field profile-field--row">
        <label className="profile-field__label" htmlFor="notifyEmail">
          {t('E-mails de resumo semanal, convites para voltar a treinar e novidades')}
        </label>
        <input
          type="checkbox" id="notifyEmail"
          checked={isNotifyEnabled(user.user_metadata, 'notifyEmail')}
          onChange={e => updateProfile({ notifyEmail: e.target.checked })
            .then(({ error }) => error && toast(`❌ ${friendlyError(error)}`))}
        />
      </div>
      <span className="profile-field__hint">{t('E-mails sobre a sua conta, como redefinição de senha, continuam sendo enviados.')}</span>
    </>
  );
}

export function ExportSection({ exporting, onExport, restore = null }) {
  return (
    <>
      <p className="profile-field__hint">{t('Baixe seus dados a qualquer momento — nenhuma biblioteca externa é usada, tudo é gerado no seu navegador.')}</p>
      <div className="export-actions">
        <button className="btn btn--outline btn--sm" disabled={exporting} onClick={() => onExport(exportSummaryCSV, t('o resumo (CSV)'))}>{t('📊 Resumo (CSV)')}</button>
        <button className="btn btn--outline btn--sm" disabled={exporting} onClick={() => onExport(uid => exportDiaryCSV(uid, todayDate()), t('o diário alimentar (CSV)'))}>{t('🍽️ Diário alimentar (CSV)')}</button>
        <button className="btn btn--outline btn--sm" disabled={exporting} onClick={() => onExport(exportBackupJSON, t('o backup (JSON)'))}>{t('💾 Backup completo (JSON)')}</button>
        <button className="btn btn--outline btn--sm" disabled={exporting} onClick={() => onExport(printReport, t('o relatório'))}>{t('🖨️ Relatório para imprimir')}</button>
      </div>
      {restore}
    </>
  );
}

const RATES = [
  { value: 0.9, label: t('Mais lenta') },
  { value: 1, label: t('Normal') },
  { value: 1.1, label: t('Mais rápida') },
];

// Treinador por voz do modo treino. Cada escolha vale na hora neste aparelho
// (a amostra usa ela) e vai para o perfil para acompanhar a conta.
export function CoachSection({ updateProfile, toast }) {
  const [prefs, setPrefs] = useState(getCoachPrefs);
  const [voices, setVoices] = useState([]);

  useEffect(() => {
    let alive = true;
    listPtVoices().then(list => { if (alive) setVoices(list); });
    return () => { alive = false; };
  }, []);

  useEffect(() => coachStop, []);

  function change(patch, profilePatch) {
    setPrefs(saveCoachPrefs(patch));
    updateProfile(profilePatch).then(({ error }) => error && toast(`❌ ${friendlyError(error)}`));
  }

  function toggle(e) {
    const enabled = e.target.checked;
    change({ enabled }, { coachEnabled: enabled });
    if (enabled) coachSample();
    else coachStop();
  }

  return (
    <>
      <p className="profile-field__hint">{t('O treinador fala durante o modo treino: apresenta os exercícios, conta o descanso e comemora seus recordes. Use fone ou aumente o volume de mídia.')}</p>
      <div className="profile-field profile-field--row">
        <label className="profile-field__label" htmlFor="coachEnabled">{t('Falar durante o treino')}</label>
        <input type="checkbox" id="coachEnabled" checked={prefs.enabled} onChange={toggle} />
      </div>

      {voices.length > 1 && (
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="coachVoice">{t('Voz do aparelho')}</label>
          <select
            id="coachVoice" className="input input--sm" value={prefs.voiceName}
            onChange={e => { setPrefs(saveCoachPrefs({ voiceName: e.target.value })); coachSample(); }}
          >
            <option value="">{t('Automática (a melhor do aparelho)')}</option>
            {voices.map(v => (
              <option key={v.name} value={v.name}>
                {[v.name, v.gender && (v.gender === 'male' ? t('masculina') : t('feminina')), v.natural && t('mais natural')].filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
          <p className="profile-field__hint">{t('A voz é a do seu aparelho. Para soar mais humana, escolha uma marcada como "mais natural" ou baixe uma voz em português de alta qualidade nas configurações de fala do aparelho.')}</p>
        </div>
      )}

      <div className="profile-field">
        <label className="profile-field__label" htmlFor="coachTone">{t('Jeito de falar')}</label>
        <select
          id="coachTone" className="input input--sm" value={prefs.tone}
          onChange={e => change({ tone: e.target.value }, { coachTone: e.target.value })}
        >
          <option value="animado">{t('Animado')}</option>
          <option value="zoeira">{t('Zoeira')}</option>
          <option value="calmo">{t('Calmo')}</option>
        </select>
      </div>

      <div className="profile-field">
        <label className="profile-field__label" htmlFor="coachFrequency">{t('Quanto ele fala')}</label>
        <select
          id="coachFrequency" className="input input--sm" value={prefs.frequency}
          onChange={e => change({ frequency: e.target.value }, { coachFrequency: e.target.value })}
        >
          <option value="full">{t('Tudo (exercícios, descanso e recordes)')}</option>
          <option value="light">{t('Só o essencial (início, recordes e fim)')}</option>
          <option value="free">{t('À vontade (também dá dicas e te chama se o treino parar)')}</option>
        </select>
        <p className="profile-field__hint">{t('Ele comenta sua evolução: a carga da última vez, a metade do treino, a meta da semana.')}</p>
      </div>

      <div className="profile-field">
        <label className="profile-field__label" htmlFor="coachRate">{t('Velocidade da fala')}</label>
        <select
          id="coachRate" className="input input--sm" value={prefs.rate}
          onChange={e => change({ rate: Number(e.target.value) }, { coachRate: Number(e.target.value) })}
        >
          {RATES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </div>

      <button type="button" className="btn btn--outline btn--sm" onClick={coachSample}>{t('🔊 Ouvir amostra')}</button>
    </>
  );
}
