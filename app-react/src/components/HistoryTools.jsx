import { useEffect, useState } from 'react';
import { searchExerciseHistory, fetchYearOverview, MIN_SEARCH, MONTH_NAMES } from '../lib/workoutHistory';
import { formatDuration, parseLocalDate } from '../lib/utils';
import Skeleton from './Skeleton';
import { t, locale, nSeries } from '../lib/i18n';

const fmtDay = d => parseLocalDate(d).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' });

// Busca pelo nome do exercício: cada resultado é um dia, com a melhor série daquele dia.
// Tocar leva ao treino naquele dia, no calendário.
export function ExerciseSearch({ userId, onPick }) {
  const [text, setText] = useState('');
  const [state, setState] = useState({ query: '', rows: null, failed: false });

  useEffect(() => {
    const q = text.trim();
    if (q.length < MIN_SEARCH) return undefined;
    let active = true;
    const id = setTimeout(() => {
      searchExerciseHistory(userId, q)
        .then(rows => { if (active) setState({ query: q, rows, failed: false }); })
        .catch(err => { console.error('searchExerciseHistory:', err); if (active) setState({ query: q, rows: [], failed: true }); });
    }, 300);
    return () => { active = false; clearTimeout(id); };
  }, [text, userId]);

  const q = text.trim();
  const searching = q.length >= MIN_SEARCH;
  const loading = searching && state.query !== q;
  const rows = searching && !loading ? state.rows : null;

  return (
    <div className="dash-card history-search">
      <input
        className="input" type="search" value={text} onChange={e => setText(e.target.value)}
        placeholder={t('🔎 Buscar exercício (ex.: supino)')} aria-label={t('Buscar exercício no histórico')}
      />
      {q.length > 0 && !searching && <p className="profile-field__hint m-0">{t('Digite ao menos {n} letras.', { n: MIN_SEARCH })}</p>}
      {loading && <Skeleton height={60} />}
      {rows && state.failed && <p className="dash-empty">{t('Não foi possível buscar agora.')}</p>}
      {rows && !state.failed && rows.length === 0 && <p className="dash-empty">{t('Nenhum treino com esse exercício.')}</p>}
      {rows && rows.length > 0 && (
        <ul className="history-search__list">
          {rows.map(r => (
            <li key={`${r.date}|${r.exercise}`}>
              <button type="button" className="history-search__item" onClick={() => onPick(r.date)}>
                <span className="history-search__date">{fmtDay(r.date)}</span>
                <span className="history-search__name">{r.exercise}</span>
                <span className="history-search__best">
                  {r.carga !== null ? `${r.carga.toLocaleString(locale)} kg${r.reps !== null ? ` × ${r.reps}` : ''}` : (r.reps !== null ? t('{n} reps', { n: r.reps }) : nSeries(r.sets))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// 12 meses do ano de relance: treinos concluídos por mês. Tocar abre o mês.
export function YearView({ userId, year, onYear, onPickMonth, maxYear }) {
  const [state, setState] = useState({ year: null, months: null, failed: false });

  useEffect(() => {
    let active = true;
    fetchYearOverview(userId, year)
      .then(months => { if (active) setState({ year, months, failed: false }); })
      .catch(err => { console.error('fetchYearOverview:', err); if (active) setState({ year, months: null, failed: true }); });
    return () => { active = false; };
  }, [userId, year]);

  const loading = state.year !== year;
  const months = loading ? null : state.months;
  const max = Math.max(1, ...(months || []).map(m => m.treinos));
  const total = (months || []).reduce((s, m) => s + m.treinos, 0);
  const seconds = (months || []).reduce((s, m) => s + m.seconds, 0);

  return (
    <div className="dash-card history-year">
      <div className="history-cal__head">
        <button type="button" className="icon-btn" aria-label={t('Ano anterior')} onClick={() => onYear(year - 1)}>‹</button>
        <div className="history-cal__title">{year}</div>
        <button type="button" className="icon-btn" aria-label={t('Próximo ano')} disabled={year >= maxYear} onClick={() => onYear(year + 1)}>›</button>
      </div>
      {loading && <Skeleton height={140} />}
      {!loading && state.failed && <p className="dash-empty">{t('Não foi possível carregar o ano.')}</p>}
      {months && (
        <>
          <p className="profile-field__hint m-0">
            {total === 1 ? t('1 treino concluído em {year}', { year }) : t('{n} treinos concluídos em {year}', { n: total, year })}{seconds ? ` · ${formatDuration(seconds * 1000)}` : ''}
          </p>
          <ul className="history-year__grid">
            {months.map((m, i) => (
              <li key={i}>
                <button type="button" className="history-year__month" onClick={() => onPickMonth(i)} aria-label={t('{month}: {n} treinos', { month: MONTH_NAMES[i], n: m.treinos })}>
                  <span className="history-year__bar" aria-hidden="true"><i style={{ height: `${Math.round((m.treinos / max) * 100)}%` }} /></span>
                  <strong>{m.treinos}</strong>
                  <small>{MONTH_NAMES[i].slice(0, 3)}</small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
