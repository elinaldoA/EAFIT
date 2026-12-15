import { useMemo } from 'react';
import { t } from '../../lib/i18n';
import { readiness, READINESS_TITLE, READINESS_TEXT, SWAP_TEXT, RAN_TODAY_TEXT } from './readiness';
import RunWhy from './RunWhy';

// Cartão de prontidão da aba Gravar: diz, antes de começar, se hoje o corpo pede
// treino forte, normal, leve ou descanso (readiness.js). Sem histórico, não aparece.
export default function ReadinessCard({ runs, today, session }) {
  const r = useMemo(() => readiness(runs, today, session), [runs, today, session]);
  if (!r) return null;
  const sign = n => (n > 0 ? `+${Math.round(n)}` : String(Math.round(n)));
  return (
    <div className={`dash-card run-ready run-ready--${r.level}`} role="status" aria-label={t('Prontidão para correr')}>
      <strong className="run-ready__title">{READINESS_TITLE[r.level]()}</strong>
      <p className="run-ready__text">{READINESS_TEXT[r.level]()}</p>
      {r.swap && <p className="run-ready__swap">{SWAP_TEXT()}</p>}
      {r.ranToday && <p className="run-ready__swap">{RAN_TODAY_TEXT()}</p>}
      <div className="run-load__numbers">
        <div><strong>{sign(r.form)}</strong><small>{t('frescor')}</small></div>
        <div><strong>{Math.round(r.fatigue)}</strong><small>{t('fadiga')}</small></div>
        <div><strong>{r.remaining > 0 ? t('{v1} h', { v1: r.remaining }) : t('ok')}</strong><small>{t('recuperação')}</small></div>
      </div>
      <RunWhy>{t('Frescor = forma − fadiga, pelo esforço das suas corridas dos últimos 42 dias. Recuperação: horas que ainda faltam das corridas dos últimos 3 dias. É uma estimativa: se o corpo pedir outra coisa, ouça o corpo.')}</RunWhy>
    </div>
  );
}
