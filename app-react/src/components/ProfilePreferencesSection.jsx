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
const NOTIFY_PREFS = [
  { key: 'notifyEngagement', label: t('Lembretes e incentivos para treinar (treino do dia, meta semanal, plano vencendo)') },
  { key: 'notifyStreakRisk', label: t('Sequência em risco (à noite, se ainda não treinou hoje)') },
  { key: 'notifyInactivity', label: t('Voltar a treinar (dias parado)') },
  { key: 'notifyWeeklySummary', label: t('Resumo semanal (segunda de manhã)') },
  { key: 'notifyWeightUpdate', label: t('Atualizar peso (segunda de manhã)') },
  { key: 'notifyRecords', label: t('Recordes e conquistas') },
  { key: 'notifyDiscomfortFollowup', label: t('Follow-up de desconforto (dias após relato forte/lesão)') },
  { key: 'notifyWater', label: t('Beber água (ao longo do dia, até bater a meta)') },
  { key: 'notifyMeals', label: t('Registrar refeições: café, almoço, lanche, jantar e ceia (se você usa o diário e ainda não registrou)') },
  { key: 'notifyProteinGoal', label: t('Proteína abaixo da meta (fim da tarde)') },
  { key: 'notifyNutritionSummary', label: t('Resumo semanal da nutrição (segunda de manhã)') },
];

// Central de notificações: três níveis, gravados em user_metadata.notifyLevel.
const LEVELS = [
  { key: 'all', icon: '🔔', label: t('Notificar tudo'), hint: t('Lembretes, incentivos, resumos, sono, respiração, jejum e avisos de amigos. Você ainda escolhe cada um abaixo.') },
  { key: 'basic', icon: '🔕', label: t('Notificação básica'), hint: t('Só o essencial: treino do dia, sequência em risco, água, suplementos e injetável, desconforto e avisos do seu personal (aulas e mensagens).') },
  { key: 'none', icon: '🚫', label: t('Nenhuma'), hint: t('Nenhum aviso automático: nem lembretes, nem incentivos, nem avisos do personal. E-mails seguem a opção mais abaixo.') },
];

function NotificationCenter({ user, updateProfile, toast }) {
  const level = notifyLevelOf(user.user_metadata);
  const pick = key => updateProfile({ notifyLevel: key === 'all' ? null : key })
    .then(({ error }) => (error ? toast(`❌ ${friendlyError(error)}`) : toast(t('🔔 Central de notificações atualizada'))));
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
      <span className="profile-field__hint">{LEVELS.find(l => l.key === level).hint}</span>
    </div>
  );
}

// Módulo de corrida: sem lembretes de treino, água, refeição, proteína e
// peso (as telas não existem lá). Fica o incentivo para correr, que traz o
// resumo semanal da corrida.
const RUN_NOTIFY_PREFS = [
  { key: 'notifyEngagement', label: t('Lembretes e incentivos para correr (resumo da semana de corrida e volta aos treinos)') },
];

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

export function NotificationsSection({ user, updateProfile, toast, remindersEnabled, toggleReminders, running = false }) {
  const prefs = running ? RUN_NOTIFY_PREFS : NOTIFY_PREFS;
  const level = notifyLevelOf(user.user_metadata);
  return (
    <>
      <NotificationCenter user={user} updateProfile={updateProfile} toast={toast} />
      <div className="profile-field profile-field--row">
        <label className="profile-field__label" htmlFor="remindersToggle">
          {running ? t('Receber avisos no aparelho, mesmo com o app fechado') : t('Lembretes de refeição, treino e água (app aberto)')}
        </label>
        <input
          type="checkbox" id="remindersToggle"
          checked={remindersEnabled} onChange={toggleReminders}
          disabled={!isReminderSupported()}
        />
      </div>
      {!isReminderSupported() && (
        <p className="dash-empty">
          {isIosSafariNotInstalled()
            ? t('No iPhone/iPad, notificações só funcionam depois de instalar o app: toque em Compartilhar → "Adicionar à Tela de Início".')
            : t('Notificações não são suportadas neste navegador.')}
        </p>
      )}
      {isNative() && remindersEnabled && (
        <p className="dash-empty">
          {getPushStatus() === 'active' && t('Avisos no app: ativos neste aparelho.')}
          {getPushStatus() === 'failed' && t('Avisos no app: indisponíveis ({reason}). Só a água chega, pelos lembretes do aparelho.', { reason: getLastPushFailure() })}
          {getPushStatus() === 'unknown' && t('Avisos no app: ainda não registrados. Reabra o app.')}
        </p>
      )}
      <button
        className="btn btn--outline btn--sm"
        disabled={!isReminderSupported()}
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

      <QuietHoursField user={user} updateProfile={updateProfile} toast={toast} />

      {level === 'all' && prefs.map(({ key, label }) => (
        <div className="profile-field profile-field--row" key={key}>
          <label className="profile-field__label" htmlFor={key}>{label}</label>
          <input
            type="checkbox" id={key}
            checked={isNotifyEnabled(user.user_metadata, key)}
            disabled={!remindersEnabled}
            onChange={e => updateProfile({ [key]: e.target.checked })
              .then(({ error }) => error && toast(`❌ ${friendlyError(error)}`))}
          />
        </div>
      ))}

      {/* Aviso dentro do modo treino: não depende das notificações do aparelho. */}
      {!running && level !== 'none' && (
      <div className="profile-field profile-field--row">
        <label className="profile-field__label" htmlFor="notifyWorkoutWater">
          {t('Lembrar de beber água durante o treino (automático a cada 15 min de treino)')}
        </label>
        <input
          type="checkbox" id="notifyWorkoutWater"
          checked={isNotifyEnabled(user.user_metadata, 'notifyWorkoutWater')}
          onChange={e => updateProfile({ notifyWorkoutWater: e.target.checked })
            .then(({ error }) => error && toast(`❌ ${friendlyError(error)}`))}
        />
      </div>
      )}

      {/* E-mail não depende do push: vale mesmo com os lembretes desligados. */}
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
