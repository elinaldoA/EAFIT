import { t } from '../lib/i18n';

// Cartão no topo do Treino para o treino que ficou aberto. Com série marcada,
// oferece salvar como feito; sem nenhuma, recomeçar.
export default function AbandonedWorkout({ day, setsDone, onSave, onRestart, onDiscard }) {
  return (
    <section className="name-prompt" aria-label={t('Treino em aberto')}>
      <strong>{t('Você começou o treino de {dia} e não finalizou', { dia: t(day.dia) })}</strong>
      <div className="push-prompt__actions">
        {setsDone > 0
          ? <button type="button" className="btn btn--primary btn--sm" onClick={onSave}>{t('Salvar como feito')}</button>
          : <button type="button" className="btn btn--primary btn--sm" onClick={onRestart}>{t('Treinar agora')}</button>}
        <button type="button" className="btn btn--outline btn--sm" onClick={onDiscard}>{t('Descartar cronômetro')}</button>
      </div>
    </section>
  );
}
