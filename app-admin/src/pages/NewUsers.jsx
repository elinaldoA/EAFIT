import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PERIOD_OPTIONS, FILTERS, NEW_USERS_CSV, fetchNewUsers } from '../lib/newUsers';
import { toCsv, downloadCsv } from '../lib/csv';
import { useLatest } from '../lib/useLatest';
import { useAdminAccess } from '../context/useAdminAccess';
import { AREA_LABELS } from '../lib/adminAccess';
import Loading from '../components/Loading';
import EmptyState from '../components/EmptyState';

const PAGE_SIZE = 50;
const num = n => Number(n || 0).toLocaleString('pt-BR');

function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
}

// Mesma regra de Atividades: sem a permissão de Usuários não consulta nada.
export default function NewUsers() {
  const { can } = useAdminAccess();
  if (can('users')) return <NewUsersView />;
  return (
    <div className="stack">
      <h1 className="page-title">Usuários novos</h1>
      <p className="form-msg" role="note">Seu perfil não tem a área “{AREA_LABELS.users}”.</p>
    </div>
  );
}

function NewUsersView() {
  const [days, setDays] = useState(7);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Só a última consulta grava: a resposta atrasada de um período antigo é descartada.
  const begin = useLatest();
  const load = useCallback(async () => {
    const isLatest = begin();
    try {
      const result = await fetchNewUsers(days);
      if (!isLatest()) return;
      setData(result);
      setError('');
    } catch (err) {
      if (isLatest()) setError(err.message);
    } finally {
      if (isLatest()) setLoading(false);
    }
  }, [days, begin]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  function pickFilter(value) { setFilter(value); setPage(0); }

  const ready = !loading && !error && data;
  const all = data?.rows || [];
  const term = search.trim().toLowerCase();
  const rows = all.filter(FILTERS[filter])
    .filter(r => !term || r.name.toLowerCase().includes(term) || r.email.toLowerCase().includes(term));
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pct = n => (all.length ? Math.round((n / all.length) * 100) : 0);
  const count = key => all.filter(FILTERS[key]).length;
  const previousHint = days === 1 ? 'ontem' : `${days} dias anteriores`;
  const tiles = ready && [
    { label: 'Novos cadastros', value: all.length, filter: '', hint: `${num(data.previous)} em ${previousHint}` },
    { label: 'E-mail confirmado', value: count('confirmados'), filter: 'confirmados', hint: `${pct(count('confirmados'))}% dos novos` },
    { label: 'Já começaram', value: count('comecaram'), filter: 'comecaram', hint: `${pct(count('comecaram'))}% registrou treino, corrida ou caminhada` },
    { label: 'Ainda sem registro', value: count('sem_registro'), filter: 'sem_registro', hint: `${pct(count('sem_registro'))}% dos novos` },
  ];

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Usuários novos</h1>
          <p className="page-subtitle">Quem se cadastrou no período e se já começou a usar o app. Contas de admin ficam de fora.</p>
        </div>
        <div className="actions-row">
          <label className="field">
            <span className="field__label">Período</span>
            <select className="input" value={days} onChange={e => { setDays(Number(e.target.value)); setPage(0); }}>
              {PERIOD_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <button
            type="button" className="btn btn--small" disabled={!ready || !rows.length}
            onClick={() => downloadCsv('usuarios-novos.csv', `\uFEFF${toCsv(rows, NEW_USERS_CSV)}`)}
          >
            Exportar CSV
          </button>
        </div>
      </div>

      {error && <p className="form-msg form-msg--error" role="alert">{error}</p>}
      {loading && <Loading />}

      {tiles && (
        <div className="tile-grid tile-grid--kpi mu-tiles">
          {tiles.map(t => (
            <button
              key={t.label} type="button" aria-pressed={filter === t.filter}
              className={`tile tile--kpi mu-tile${filter === t.filter ? ' mu-tile--active' : ''}`}
              onClick={() => pickFilter(t.filter)}
            >
              <span className="tile__label">{t.label}</span>
              <span className="tile__value">{num(t.value)}</span>
              <span className="mu-tile__hint">{t.hint}</span>
            </button>
          ))}
        </div>
      )}

      <div className="card mu-toolbar">
        <input
          className="input" type="search" placeholder="Buscar por nome ou e-mail"
          aria-label="Buscar por nome ou e-mail"
          value={search} onChange={e => { setSearch(e.target.value); setPage(0); }}
        />
        <div className="mu-toolbar__info">
          <select className="input" aria-label="Situação" value={filter} onChange={e => pickFilter(e.target.value)}>
            <option value="">Todos os novos</option>
            <option value="confirmados">E-mail confirmado</option>
            <option value="nao_confirmados">E-mail não confirmado</option>
            <option value="comecaram">Já começaram</option>
            <option value="sem_registro">Ainda sem registro</option>
          </select>
          <span className="user-detail__meta">{num(rows.length)} pessoa(s)</span>
        </div>
      </div>

      {ready && !rows.length && (
        <div className="card">
          <EmptyState icon="👋" label={all.length ? 'Ninguém com esse filtro.' : 'Nenhum cadastro nesse período.'} />
        </div>
      )}

      {ready && rows.length > 0 && (
        <div className="card mu-card">
          <div className="table-wrap">
            <table className="resp-table" aria-label="Usuários novos">
              <thead>
                <tr>
                  <th scope="col">Pessoa</th>
                  <th scope="col">Cadastro</th>
                  <th scope="col">E-mail</th>
                  <th scope="col">Uso</th>
                  <th scope="col">Nível / objetivo</th>
                  <th scope="col">Último login</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(u => (
                  <tr key={u.id}>
                    <td data-label="Pessoa">
                      <Link to={`/users/${u.id}`} className="mu-person">{u.name}</Link>
                      <div className="user-detail__meta">{u.email}</div>
                    </td>
                    <td data-label="Cadastro">{formatDateTime(u.created_at)}</td>
                    <td data-label="E-mail">
                      <span className={`badge ${u.confirmed ? 'badge--ok' : 'badge--warning'}`} style={{ marginLeft: 0 }}>
                        {u.confirmed ? 'Confirmado' : 'Não confirmado'}
                      </span>
                    </td>
                    <td data-label="Uso">
                      <span className={`badge ${u.started ? 'badge--ok' : ''}`} style={{ marginLeft: 0 }}>
                        {u.started ? 'Já começou' : 'Sem registro'}
                      </span>
                    </td>
                    <td data-label="Nível / objetivo">{[u.nivel, u.meta].filter(Boolean).join(' · ') || '—'}</td>
                    <td data-label="Último login">{formatDateTime(u.last_sign_in_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {ready && rows.length > PAGE_SIZE && (
        <div className="page-header">
          <p className="user-detail__meta">página {page + 1} de {totalPages}</p>
          <div className="actions-row">
            <button type="button" className="btn btn--small" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Anterior</button>
            <button type="button" className="btn btn--small" disabled={page + 1 >= totalPages} onClick={() => setPage(p => p + 1)}>Próxima</button>
          </div>
        </div>
      )}
    </div>
  );
}
