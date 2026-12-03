import { useEffect, useMemo, useState } from 'react';
import { fmtDate } from '../lib/utils';
import { fetchClientNutrition, summarizeNutrition } from '../lib/trainerNutrition';
import { RESTRICTION_LABEL } from '../lib/dietRestrictions';
import Skeleton from '../components/Skeleton';
import { t } from '../lib/i18n';
import IconText from '../components/IconText';

const MEAL = () => ({
  cafe: t('Café da manhã'), almoco: t('Almoço'), lanche: t('Lanche'), jantar: t('Jantar'), ceia: t('Ceia'), outro: t('Outros'),
});

// Alimentação que o aluno escolheu compartilhar (só leitura): metas, médias dos
// dias registrados, % da meta por dia e os alimentos dos últimos dias.
export default function ClientNutrition({ client }) {
  const [state, setState] = useState(null);

  useEffect(() => {
    let active = true;
    fetchClientNutrition(client.id)
      .then(r => { if (active) setState(r); })
      .catch(err => { console.error('fetchClientNutrition:', err); if (active) setState({ shared: false, failed: true }); });
    return () => { active = false; };
  }, [client.id]);

  const sum = useMemo(() => (state?.shared ? summarizeNutrition(state) : null), [state]);
  const meals = MEAL();

  return (
    <div className="dash-card">
      <div className="dash-card__title"><IconText>{t('🍽️ Alimentação')}</IconText></div>
      {!state && <Skeleton height={80} />}
      {state && !state.shared && (
        <p className="dash-empty">
          {state.failed ? t('Não foi possível carregar a alimentação agora.') : t('{name} não compartilhou a alimentação com você.', { name: client.name })}
        </p>
      )}
      {sum && (
        <>
          {sum.goals ? (
            <p className="profile-field__hint m-0">
              {t('Metas: {kcal} kcal · {p} g de proteína', { kcal: sum.goals.kcal, p: sum.goals.protein })}{sum.goals.custom ? ` · ${t('definidas pelo aluno')}` : ''}
            </p>
          ) : (
            <p className="profile-field__hint m-0">{t('Sem dados do corpo para calcular as metas.')}</p>
          )}
          {sum.restrictions.length > 0 && (
            <p className="profile-field__hint m-0">{t('Restrições alimentares')}: {sum.restrictions.map(k => RESTRICTION_LABEL[k]?.() ?? k).join(', ')}</p>
          )}
          {sum.loggedDays === 0 ? (
            <p className="dash-empty">{t('Nenhum dia registrado nos últimos 14 dias.')}</p>
          ) : (
            <>
              <p className="m-0">
                <strong>{t('{n} dias registrados nos últimos 14', { n: sum.loggedDays })}</strong>
                {' · '}{t('média {kcal} kcal e {p} g de proteína', { kcal: sum.avgKcal, p: sum.avgProtein })}
              </p>
              <ul className="nutri-days">
                {sum.days.map(d => (
                  <li key={d.date}>
                    <span>{fmtDate(d.date)}</span>
                    <span>{d.kcal} kcal{d.kcalPct != null ? ` (${d.kcalPct}%)` : ''}</span>
                    <span>{d.protein} g {t('de proteína')}{d.proteinPct != null ? ` (${d.proteinPct}%)` : ''}</span>
                  </li>
                ))}
              </ul>
              {Object.keys(sum.entriesByDate).sort().reverse().map(date => (
                <div key={date}>
                  <div className="profile-field__label">{fmtDate(date)}</div>
                  <ul className="nutri-days">
                    {sum.entriesByDate[date].map((e, i) => (
                      <li key={`${date}-${i}`}><span>{meals[e.meal] || meals.outro}</span><span>{e.name}</span><span>{e.kcal} kcal</span></li>
                    ))}
                  </ul>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
