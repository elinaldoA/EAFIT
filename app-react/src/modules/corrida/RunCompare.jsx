import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { getModalRoot } from '../../lib/modalRoot';
import { useBackToClose } from '../../hooks/useBackToClose';
import { formatClock, formatKm, formatPace } from './runs';
import { compareRuns, defaultPair, formatDelta, runLabel } from './runComparison';
import { t } from '../../lib/i18n';

// Comparar duas corridas minhas: escolha as duas e veja o que mudou em distância, tempo, ritmo,
// frequência cardíaca e, com GPS nas duas, quilômetro a quilômetro. Só leitura.
export default function RunCompare({ runs, onClose }) {
  useBackToClose(onClose);
  const list = useMemo(() => (runs || []).filter(r => !r.pending), [runs]);
  const [pair, setPair] = useState(() => (defaultPair(list) || []).map(r => r.id ?? r.client_id));
  const keyOf = r => r.id ?? r.client_id;
  const a = list.find(r => keyOf(r) === pair[0]);
  const b = list.find(r => keyOf(r) === pair[1]);
  const cmp = useMemo(() => (a && b ? compareRuns(a, b) : null), [a, b]);

  useEffect(() => {
    document.body.classList.add('modal-open');
    return () => document.body.classList.remove('modal-open');
  }, []);

  const worst = cmp ? Math.max(1, ...cmp.splits.map(s => Math.max(s.a, s.b))) : 1;
  const mark = side => (cmp?.paceWinner === side ? ' ✓' : '');

  return createPortal(
    <div className="summary-modal" role="dialog" aria-modal="true" aria-label={t('Comparar corridas')}>
      <div className="summary-modal__backdrop" onClick={onClose} />
      <div className="summary-modal__panel">
        <div className="summary-modal__header">
          <h2 className="summary-modal__title">{t('⚖️ Comparar corridas')}</h2>
          <button type="button" className="summary-modal__close" aria-label={t('Fechar')} onClick={onClose}>✕</button>
        </div>

        <div className="run-compare__pick">
          {[0, 1].map(i => (
            <select
              key={i} className="input input--sm" value={pair[i] ?? ''} aria-label={i === 0 ? t('Corrida A') : t('Corrida B')}
              onChange={e => setPair(p => { const next = [...p]; next[i] = e.target.value; return next; })}
            >
              {list.map(r => <option key={keyOf(r)} value={keyOf(r)}>{runLabel(r)}</option>)}
            </select>
          ))}
        </div>

        {!cmp && <p className="dash-empty">{t('Escolha duas corridas diferentes.')}</p>}
        {cmp && a === b && <p className="dash-empty">{t('Escolha duas corridas diferentes.')}</p>}
        {cmp && a !== b && (
          <>
            <table className="run-compare__table">
              <thead><tr><th /><th>A</th><th>B</th><th>{t('A − B')}</th></tr></thead>
              <tbody>
                <tr><th>{t('Distância')}</th><td>{formatKm(a.distance_m)} km</td><td>{formatKm(b.distance_m)} km</td><td>{cmp.distanceDelta === null ? '–' : `${cmp.distanceDelta >= 0 ? '+' : '−'}${formatKm(Math.abs(cmp.distanceDelta))} km`}</td></tr>
                <tr><th>{t('Tempo')}</th><td>{formatClock(a.duration_s)}</td><td>{formatClock(b.duration_s)}</td><td>{formatDelta(cmp.durationDelta)}</td></tr>
                <tr><th>{t('Ritmo')}</th><td>{cmp.paceA === null ? '–' : `${formatPace(cmp.paceA)}/km${mark('a')}`}</td><td>{cmp.paceB === null ? '–' : `${formatPace(cmp.paceB)}/km${mark('b')}`}</td><td>{formatDelta(cmp.paceDelta)}</td></tr>
                {cmp.hrDelta !== null && (
                  <tr><th>{t('FC média')}</th><td>{a.hr.avg} bpm</td><td>{b.hr.avg} bpm</td><td>{cmp.hrDelta > 0 ? '+' : cmp.hrDelta < 0 ? '−' : ''}{Math.abs(cmp.hrDelta)}</td></tr>
                )}
                {cmp.elevDelta !== null && (
                  <tr><th>{t('Subida')}</th><td>{Math.round(a.elev_gain_m)} m</td><td>{Math.round(b.elev_gain_m)} m</td><td>{cmp.elevDelta > 0 ? '+' : cmp.elevDelta < 0 ? '−' : ''}{Math.round(Math.abs(cmp.elevDelta))} m</td></tr>
                )}
              </tbody>
            </table>
            {!cmp.sameDistance && <p className="profile-field__hint">{t('As distâncias são bem diferentes: o ritmo compara melhor que o tempo total.')}</p>}

            {cmp.splits.length > 0 ? (
              <>
                <p className="run-trend">{t('A foi mais rápida em {a} km e B em {b} km (de {n}).', { a: cmp.fasterKms.a, b: cmp.fasterKms.b, n: cmp.splits.length })}</p>
                <ul className="run-compare__splits">
                  {cmp.splits.map(s => (
                    <li key={s.km}>
                      <span className="run-compare__km">{s.km}</span>
                      <span className="run-compare__bars" aria-hidden="true">
                        <i className={`run-compare__bar${s.winner === 'a' ? ' run-compare__bar--win' : ''}`} style={{ width: `${(s.a / worst) * 100}%` }} />
                        <i className={`run-compare__bar run-compare__bar--b${s.winner === 'b' ? ' run-compare__bar--win' : ''}`} style={{ width: `${(s.b / worst) * 100}%` }} />
                      </span>
                      <span className="run-compare__times">{formatClock(s.a)} · {formatClock(s.b)} <small>({formatDelta(s.delta)})</small></span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="profile-field__hint">{t('Sem tempo por km nas duas corridas (precisa do GPS): só o total é comparado.')}</p>
            )}
          </>
        )}
      </div>
    </div>,
    getModalRoot(),
  );
}
