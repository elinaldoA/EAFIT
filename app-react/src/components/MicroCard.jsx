import { MICRO_KEYS, MICRO_INFO, dayMicronutrients, microGoals } from '../lib/micronutrients';
import { decimal, t } from '../lib/i18n';

// Minerais e vitaminas do dia, somados dos alimentos da tabela TACO que trazem o dado.
// Com sexo e idade no perfil, mostra quanto isso é da ingestão diária de referência.
export default function MicroCard({ entries, sexo, idade }) {
  const day = dayMicronutrients(entries);
  if (!day) return null;
  const goals = microGoals(sexo, idade);
  const rows = MICRO_KEYS.filter(k => day.totals[k] != null);
  const partial = day.covered < day.count;

  return (
    <details className="dash-card micro-card">
      <summary className="micro-card__title">{t('🧬 Minerais e vitaminas de hoje')}</summary>
      <ul className="micro-card__rows">
        {rows.map(k => {
          const info = MICRO_INFO[k];
          const value = day.totals[k];
          const pct = goals?.[k] ? Math.round((value / goals[k]) * 100) : null;
          return (
            <li key={k}>
              <div className="micro-card__row">
                <span>{info.label()}</span>
                <strong>{decimal(value)} {info.unit}{pct != null && <small> · {pct}%</small>}</strong>
              </div>
              {pct != null && (
                <div className="micro-card__track" role="progressbar" aria-label={info.label()} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)}>
                  <div className="micro-card__fill" style={{ width: `${Math.min(100, pct)}%` }} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="nutri-day__note">
        {goals
          ? t('% da ingestão diária de referência para o seu sexo e idade (RDA).')
          : t('Informe sexo e idade no Perfil para ver o quanto isso representa da ingestão diária de referência.')}
        {' '}
        {partial
          ? t('Só conta os alimentos da tabela TACO ({n} de {total} registros); atalhos, produtos e valores digitados não trazem esse dado.', { n: day.covered, total: day.count })
          : t('Dados da tabela TACO.')}
      </p>
    </details>
  );
}
