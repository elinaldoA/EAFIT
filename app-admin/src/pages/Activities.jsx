import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PAGE_SIZE, DAY_OPTIONS, STATUS_LABELS, STATUS_BADGE, KIND_LABELS, STATUS_CSV, FEED_CSV,
  fetchUsageStatus, fetchActivityFeed, fetchAll, formatDay, formatSeen, formatDuration, activityDetail,
} from '../lib/activityUsage';
import { toCsv, downloadCsv } from '../lib/csv';
import Loading from '../components/Loading';
import EmptyState from '../components/EmptyState';
import { useLatest } from '../lib/useLatest';
import { useAdminAccess } from '../context/useAdminAccess';
import { AREA_LABELS } from '../lib/adminAccess';

const num = n => Number(n || 0).toLocaleString('pt-BR');

// A lista mostra o que cada pessoa fez: só para quem tem a permissão de
// Usuários (o banco confere de novo nas duas funções).
export default function Activities() {
  const { can } = useAdminAccess();
  if (can('users')) return <ActivitiesView />;
  return (
    <div className="stack">
      <h1 className="page-title">Atividades</h1>
      <p className="form-msg" role="note">Seu perfil não tem a área “{AREA_LABELS.users}”.</p>
    </div>
  );
}

function ActivitiesView() {
  const [view, setView] = useState('pessoas');
  const [days, setDays] = useState(7);
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState({ view: 'pessoas', rows: [], total: 0 });
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const people = view === 'pessoas';

  useEffect(() => {
    if (searchInput === search) return; // nada novo: não volta para a página 1
    const t = setTimeout(() => { setSearch(searchInput); setPage(0); }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search]);

  // Só a última consulta grava: a resposta atrasada de um filtro antigo é descartada.
  const begin = useLatest();
  const load = useCallback(async () => {
    const isLatest = begin();
    try {
      // O resumo (cartões) vem sempre da função por pessoa.
      const usage = fetchUsageStatus(view === 'pessoas' ? { days, status, search, page } : { days, pageSize: 1 });
      const [sum, list] = await Promise.all([
        usage,
        view === 'pessoas' ? usage : fetchActivityFeed({ days, kind, search, page }),
      ]);
      if (!isLatest()) return;
      setSummary(sum.summary);
      setData({ view, rows: list.rows, total: list.total });
      setError('');
    } catch (err) {
      if (isLatest()) setError(err.message);
    } finally {
      if (isLatest()) setLoading(false);
    }
  }, [view, days, status, kind, search, page, begin]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  async function handleExport() {
    try {
      const rows = people
        ? await fetchAll(fetchUsageStatus, { days, status, search })
        : await fetchAll(fetchActivityFeed, { days, kind, search });
      const name = people ? 'uso-do-app.csv' : 'atividades.csv';
      downloadCsv(name, `\uFEFF${toCsv(rows, people ? STATUS_CSV : FEED_CSV)}`);
      setNotice(rows.length < data.total ? `O CSV saiu com ${num(rows.length)} de ${num(data.total)} linhas. Reduza o período ou filtre.` : '');
    } catch (err) {
      setError(err.message);
    }
  }

  function pickView(value) { setView(value); setPage(0); }
  function pickStatus(value) { setStatus(value); setView('pessoas'); setPage(0); }

  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const pct = n => (summary && summary.total ? Math.round((n / summary.total) * 100) : 0);
  const tiles = summary && [
    { label: 'Contas (sem admins)', value: summary.total, status: '', hint: 'base analisada' },
    { label: 'Usando', value: summary.ativo, status: 'ativo', hint: `${pct(summary.ativo)}% registrou algo no período` },
    { label: 'Pararam', value: summary.parado, status: 'parado', hint: `${pct(summary.parado)}% já usou, mas não no período` },
    { label: 'Nunca registraram', value: summary.nunca, status: 'nunca', hint: `${pct(summary.nunca)}% da base` },
  ];
  // Enquanto a troca de visão carrega, as linhas antigas têm outro formato.
  const ready = !loading && !error && data.view === view;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Atividades</h1>
          <p className="page-subtitle">
            Quem está usando o app e o que executou: treinos, corridas, caminhadas e pedais registrados nos últimos {days} dias.
          </p>
        </div>
        <div className="actions-row">
          <label className="field">
            <span className="field__label">Período</span>
            <select className="input" value={days} onChange={e => { setDays(Number(e.target.value)); setPage(0); }}>
              {DAY_OPTIONS.map(d => <option key={d} value={d}>{d} dias</option>)}
            </select>
          </label>
          <button type="button" className="btn btn--small" onClick={handleExport}>Exportar CSV</button>
        </div>
      </div>

      {error && <p className="form-msg form-msg--error" role="alert">{error}</p>}

      {notice && <p className="form-msg form-msg--error" role="alert">{notice}</p>}

      {tiles && (
        <>
          <div className="tile-grid tile-grid--kpi mu-tiles">
            {tiles.map(t => (
              <button
                key={t.label} type="button" aria-pressed={people && status === t.status}
                className={`tile tile--kpi mu-tile${people && status === t.status ? ' mu-tile--active' : ''}`}
                onClick={() => pickStatus(t.status)}
              >
                <span className="tile__label">{t.label}</span>
                <span className="tile__value">{num(t.value)}</span>
                <span className="mu-tile__hint">{t.hint}</span>
              </button>
            ))}
          </div>
          <p className="user-detail__meta">
            No período: {num(summary.workouts)} dia(s) de treino · {num(summary.runs)} corrida(s) · {num(summary.walks)} caminhada(s) · {num(summary.rides)} pedal(is).
          </p>
        </>
      )}

      <div className="actions-row">
        {[['pessoas', 'Por pessoa'], ['feed', 'Atividades executadas']].map(([value, label]) => (
          <button
            key={value} type="button" aria-pressed={view === value}
            className={`btn btn--small${view === value ? ' btn--primary' : ''}`}
            onClick={() => pickView(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="card mu-toolbar">
        <input
          className="input" type="search" placeholder="Buscar por nome ou e-mail"
          aria-label="Buscar por nome ou e-mail"
          value={searchInput} onChange={e => setSearchInput(e.target.value)}
        />
        <div className="mu-toolbar__info">
          {people ? (
            <select className="input" aria-label="Situação" value={status} onChange={e => pickStatus(e.target.value)}>
              <option value="">Todas as situações</option>
              {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          ) : (
            <select className="input" aria-label="Tipo de atividade" value={kind} onChange={e => { setKind(e.target.value); setPage(0); }}>
              <option value="">Todos os tipos</option>
              {Object.entries(KIND_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          )}
          <span className="user-detail__meta">{num(data.total)} {people ? 'pessoa(s)' : 'atividade(s)'}</span>
        </div>
      </div>

      {loading && <Loading />}

      {ready && !data.rows.length && (
        <div className="card">
          <EmptyState icon="🏃" label={people ? 'Ninguém com esse filtro.' : 'Nenhuma atividade nesse período.'} />
        </div>
      )}

      {ready && data.rows.length > 0 && people && (
        <div className="card mu-card">
          <div className="table-wrap">
            <table className="resp-table" aria-label="Uso por pessoa">
              <thead>
                <tr>
                  <th scope="col">Pessoa</th>
                  <th scope="col">Situação</th>
                  <th scope="col" className="mu-num">Treinos</th>
                  <th scope="col" className="mu-num">Corridas</th>
                  <th scope="col" className="mu-num">Caminhadas</th>
                  <th scope="col" className="mu-num">Pedais</th>
                  <th scope="col">Última atividade</th>
                  <th scope="col">Último acesso</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map(u => (
                  <tr key={u.id}>
                    <td data-label="Pessoa">
                      <Link to={`/users/${u.id}`} className="mu-person">{u.name}</Link>
                      <div className="user-detail__meta">{u.email}</div>
                    </td>
                    <td data-label="Situação">
                      <span className={`badge ${STATUS_BADGE[u.status] || ''}`} style={{ marginLeft: 0 }}>
                        {STATUS_LABELS[u.status] || u.status}
                      </span>
                    </td>
                    <td data-label="Treinos" className="mu-num">{u.workouts}</td>
                    <td data-label="Corridas" className="mu-num">{u.runs}</td>
                    <td data-label="Caminhadas" className="mu-num">{u.walks}</td>
                    <td data-label="Pedais" className="mu-num">{u.rides || 0}</td>
                    <td data-label="Última atividade">{formatDay(u.last_activity)}</td>
                    <td data-label="Último acesso">{formatSeen(u.last_seen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {ready && data.rows.length > 0 && !people && (
        <div className="card mu-card">
          <div className="table-wrap">
            <table className="resp-table" aria-label="Atividades executadas">
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Pessoa</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Detalhe</th>
                  <th scope="col" className="mu-num">Duração</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map(a => (
                  <tr key={`${a.kind}-${a.id}`}>
                    <td data-label="Data">{formatDay(a.day)}</td>
                    <td data-label="Pessoa">
                      <Link to={`/users/${a.user_id}`} className="mu-person">{a.name}</Link>
                      <div className="user-detail__meta">{a.email}</div>
                    </td>
                    <td data-label="Tipo">{KIND_LABELS[a.kind] || a.kind}</td>
                    <td data-label="Detalhe">{activityDetail(a)}</td>
                    <td data-label="Duração" className="mu-num">{formatDuration(a.duration_s)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {ready && data.total > PAGE_SIZE && (
        <div className="page-header">
          <p className="user-detail__meta">
            {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, data.total)} de {num(data.total)} · página {page + 1} de {totalPages}
          </p>
          <div className="actions-row">
            <button type="button" className="btn btn--small" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Anterior</button>
            <button type="button" className="btn btn--small" disabled={page + 1 >= totalPages} onClick={() => setPage(p => p + 1)}>Próxima</button>
          </div>
        </div>
      )}
    </div>
  );
}
