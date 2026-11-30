import { useState } from 'react';
import { weightUnit, autoSuggestOn } from '../lib/trainingPrefs';
import { buildPlanCalendar, downloadCalendar } from '../lib/planCalendar';
import { useWorkout } from '../context/useWorkout';
import { friendlyError } from '../lib/friendlyError';
import { t } from '../lib/i18n';

// "Ajustes do treino" (Perfil → Mais ajustes): unidade de carga, carga
// automática e o plano no calendário do aparelho. Cada escolha vai para a conta.
export default function ProfileTrainingSection({ user, updateProfile, toast }) {
  const { activePlanDays } = useWorkout();
  const [hour, setHour] = useState(() => user?.user_metadata?.trainingHour ?? 18);
  const unit = weightUnit(user);
  const save = (patch, okMsg) => updateProfile(patch).then(({ error }) => {
    if (error) toast(`❌ ${friendlyError(error)}`);
    else if (okMsg) toast(okMsg);
  });

  function handleCalendar() {
    const ics = buildPlanCalendar(activePlanDays, { hour: Number(hour) || 18 });
    if (!ics) { toast(t('Seu plano não tem dias de treino para exportar.')); return; }
    downloadCalendar(ics);
    toast(t('📅 Calendário baixado: abra o arquivo para adicionar ao seu calendário'));
  }

  return (
    <>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="weightUnit">{t('Unidade de carga')}</label>
        <select
          id="weightUnit" className="input input--sm" value={unit}
          onChange={e => save({ weightUnit: e.target.value }, t('✅ Unidade salva'))}
        >
          <option value="kg">kg</option>
          <option value="lb">lb</option>
        </select>
        <span className="profile-field__hint">{t('Vale nas séries, sugestões e no resumo do treino. Os dados continuam guardados em kg; histórico e gráficos seguem em kg.')}</span>
      </div>

      <div className="profile-field profile-field--row">
        <label className="profile-field__label" htmlFor="autoSuggest">{t('Preencher a carga sugerida sozinho ao iniciar o exercício')}</label>
        <input
          type="checkbox" id="autoSuggest" checked={autoSuggestOn(user)}
          onChange={e => save({ autoSuggest: e.target.checked })}
        />
      </div>
      <span className="profile-field__hint">{t('A Série 1 (e as outras, quando há meta de reps) já vem com a sugestão do app. Em semana leve não preenche, e você pode ajustar antes de marcar.')}</span>

      <div className="profile-field">
        <label className="profile-field__label" htmlFor="calendarHour">{t('Plano no calendário')}</label>
        <select id="calendarHour" className="input input--sm" value={hour} onChange={e => setHour(e.target.value)}>
          {Array.from({ length: 19 }, (_, i) => i + 5).map(h => (
            <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
          ))}
        </select>
        <button type="button" className="btn btn--outline btn--sm" onClick={handleCalendar}>{t('📅 Baixar calendário (.ics)')}</button>
        <span className="profile-field__hint">{t('Cria um evento semanal para cada dia de treino do plano ativo, no horário escolhido.')}</span>
      </div>
    </>
  );
}
