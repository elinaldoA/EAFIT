import { useEffect, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { fetchExerciseSetsWithDates } from '../lib/records';
import { LIFTS, LEVEL_NAMES, MAX_REPS, currentBodyweight, bestOneRm, strengthLevel } from '../lib/strengthLevel';
import Skeleton from './Skeleton';
import { t, locale } from '../lib/i18n';

const num = (v, digits = 1) => v.toLocaleString(locale, { maximumFractionDigits: digits });

// Nível de força (ver lib/strengthLevel.js) na aba Recordes da Evolução.
export default function StrengthLevel({ weightLogs }) {
  const { user } = useAuth();
  const userId = user?.id;
  const sexo = user?.user_metadata?.sexo;
  const bodyweight = currentBodyweight(weightLogs, user?.user_metadata?.peso);
  const ready = !!userId && ['M', 'F'].includes(sexo) && !!bodyweight;
  const [bests, setBests] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready) return undefined;
    let cancelled = false;
    setFailed(false);
    Promise.all(LIFTS.map(async lift => {
      const sets = await Promise.all(lift.exercises.map(name => fetchExerciseSetsWithDates(userId, name)));
      return [lift.key, bestOneRm(sets.flat())];
    }))
      .then(entries => { if (!cancelled) setBests(Object.fromEntries(entries)); })
      .catch(err => { console.error('StrengthLevel:', err); if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [ready, userId]);

  return (
    <div className="section-group">
      <div className="section-group__label">{t('Nível de força')}</div>
      <div className="dash-card">
        {!ready ? (
          <p className="dash-empty">{t('Preencha seu sexo e peso no Perfil para ver seu nível de força.')}</p>
        ) : failed ? (
          <p className="dash-empty">{t('Não deu para calcular o seu nível agora. Tente de novo mais tarde.')}</p>
        ) : !bests ? <Skeleton height={100} /> : (
          <>
            <div className="strength-list">
              {LIFTS.map(lift => {
                const oneRm = bests[lift.key];
                const r = strengthLevel(lift, sexo, bodyweight, oneRm);
                return (
                  <div className="strength-row" key={lift.key}>
                    <div className="strength-row__head">
                      <span className="strength-row__name">{lift.label}</span>
                      {r && <span className="strength-row__level">{LEVEL_NAMES[r.level]}</span>}
                    </div>
                    {r ? (
                      <>
                        <div className="strength-row__bar" aria-hidden="true"><span style={{ width: `${r.pct}%` }} /></div>
                        <p className="strength-row__text">
                          {t('1RM estimado {kg} kg · {ratio}× o peso corporal', { kg: num(oneRm), ratio: num(r.ratio, 2) })}
                        </p>
                        <p className="strength-row__text">
                          {r.nextKg === null
                            ? t('Você está na faixa mais alta.')
                            : t('Faltam {kg} kg de 1RM para {nivel}.', { kg: num(r.nextKg), nivel: LEVEL_NAMES[r.level + 1] })}
                        </p>
                      </>
                    ) : (
                      <p className="strength-row__text">{t('Registre uma série de até {n} repetições para ver o nível.', { n: MAX_REPS })}</p>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="dash-card__subtitle strength-note">
              {t('Conta a carga total, com a barra, nos últimos 6 meses, para {peso} kg de peso corporal. Faixas baseadas em atletas de competição de 18 a 39 anos (dados do OpenPowerlifting): servem de referência, não de avaliação.', { peso: num(bodyweight) })}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
