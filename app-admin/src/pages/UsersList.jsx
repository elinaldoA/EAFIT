import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAdminAuth } from '../context/useAdminAuth';
import { useAdminAccess } from '../context/useAdminAccess';
import { fetchSegments, createSegment, hasFilters, MODULE_LABELS } from '../lib/segments';
import { fetchUsersPage, fetchDeactivatedIds, fetchProviders, fetchCountries, fetchCountrySummary, fetchPlaceSummary, placeOptions, PAGE_SIZE } from '../lib/users';
import { countryName, flag } from '../lib/geo';
import { exportCutNotice } from '../lib/listLimits';
import { toCsv, downloadCsv } from '../lib/csv';
import Loading from '../components/Loading';
import EmptyState from '../components/EmptyState';
import { METAS, NIVEIS } from '../lib/userDetailHelpers';

const PAGE_SIZES = [25, 50, 100];
import { toggleId, toggleAll, bulkAction, bulkNotify, summarize } from '../lib/bulkActions';
import { softFail } from '../lib/softFail';
import { useConfirm, usePrompt } from '../context/confirmContext';
import LoadError from '../components/LoadError';
import RequireArea from '../components/RequireArea';

const CSV_COLUMNS = [
  { key: 'nome', label: 'Nome' }, { key: 'sobrenome', label: 'Sobrenome' },
  { key: 'apelido', label: 'Apelido' }, { key: 'email', label: 'Email' },
  { key: 'peso_alvo', label: 'PesoAlvo' }, { key: 'nivel', label: 'Nivel' }, { key: 'meta', label: 'Meta' },
  { key: 'last_training', label: 'UltimoTreino' }, { key: 'trainings_30d', label: 'Treinos30d' },
  { key: 'plan_end_date', label: 'FimDoPlano' }, { key: 'created_at', label: 'CriadoEm' },
  { key: 'last_sign_in_at', label: 'UltimoLogin' }, { key: 'email_confirmed_at', label: 'Confirmado' },
  { key: 'banned_until', label: 'BanidoAte' }, { key: 'deactivated', label: 'Desativado' },
  { key: 'is_admin', label: 'Admin' }, { key: 'login', label: 'Login' },
  { key: 'pais', label: 'Pais' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'Todos os status' },
  { value: 'active', label: 'Ativos' },
  { value: 'admin', label: 'Admins' },
  { value: 'banned', label: 'Banidos' },
  { value: 'deactivated', label: 'Desativados' },
  { value: 'unconfirmed', label: 'Não confirmados' },
  { value: 'inactive', label: 'Inativos (14+ dias sem treinar)' },
  { value: 'never_trained', label: 'Nunca treinaram' },
  { value: 'dormant', label: 'Sumidos (7+ dias sem treinar nem abrir o app)' },
];

const SORT_OPTIONS = [
  { value: 'created_desc', label: 'Mais recentes' },
  { value: 'created_asc', label: 'Mais antigos' },
  { value: 'login_desc', label: 'Último login' },
  { value: 'training_desc', label: 'Treinou há menos tempo' },
  { value: 'training_asc', label: 'Treinou há mais tempo' },
  { value: 'trainings_desc', label: 'Mais treinos (30 dias)' },
];

// Sem segundos: a coluna fica estreita e a tabela cabe sem rolar de lado.
function formatDate(value, withTime = true) {
  if (!value) return '—';
  const d = new Date(value);
  return withTime ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : d.toLocaleDateString('pt-BR');
}

// Página de usuários com a marca de conta desativada em cada linha.
async function fetchPage(params) {
  const [{ rows, total }, deactivated] = await Promise.all([fetchUsersPage(params), fetchDeactivatedIds()]);
  const ids = rows.map(r => r.id);
  const [providers, countries] = await Promise.all([fetchProviders(ids), fetchCountries(ids)]);
  return {
    rows: rows.map(r => ({
      ...r,
      deactivated: deactivated.has(r.id),
      providers: providers.get(r.id) || [],
      login: (providers.get(r.id) || []).join('+'),
      country: countries.get(r.id) || '',
      pais: countries.get(r.id) ? countryName(countries.get(r.id)) : '',
    })),
    total,
  };
}

function formatDay(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function initials(u) {
  const base = [u.nome, u.sobrenome].filter(Boolean).join(' ') || u.email || '?';
  const parts = base.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[1][0] : '')).toUpperCase();
}

function StatusBadges({ u }) {
  return (
    <>
      {u.is_admin && <span className="badge badge--admin">admin</span>}
      {u.deactivated && <span className="badge badge--danger">desativado</span>}
      {!u.deactivated && u.banned_until && new Date(u.banned_until) > new Date() && <span className="badge badge--danger">banido</span>}
      {!u.email_confirmed_at && <span className="badge badge--warning">não confirmado</span>}
      {!u.is_admin && !u.banned_until && u.email_confirmed_at && <span className="badge badge--ok">ativo</span>}
    </>
  );
}

export default function UsersList() {
  const ask = useConfirm();
  const prompt = usePrompt();
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('created_desc');
  const [nivel, setNivel] = useState('');
  const [meta, setMeta] = useState('');
  const [country, setCountry] = useState('');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [module, setModule] = useState('');
  const [places, setPlaces] = useState([]);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [exportMsg, setExportMsg] = useState('');
  const [segments, setSegments] = useState([]);
  const [countrySummary, setCountrySummary] = useState([]);
  const [segmentMsg, setSegmentMsg] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMsg, setBulkMsg] = useState('');
  const seenRows = useRef(new Map());
  const { adminUser } = useAdminAuth();
  const { can } = useAdminAccess();
  const canWrite = can('users');
  const canNotify = can('notifications');
  const [searchParams, setSearchParams] = useSearchParams();

  // Debounce simples: só dispara a busca 300ms depois do usuário parar de
  // digitar, pra não fazer uma query por tecla.
  useEffect(() => {
    if (searchInput === search) return; // nada novo: não volta para a página 1
    const t = setTimeout(() => { setSearch(searchInput); setPage(0); }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search]);

  useEffect(() => { fetchSegments().then(setSegments).catch(softFail('Usuários: segmentos')); }, []);
  useEffect(() => { fetchCountrySummary().then(setCountrySummary); }, []);
  useEffect(() => { fetchPlaceSummary().then(setPlaces); }, []);

  // Filtro novo volta para a primeira página (na mesma atualização: uma consulta só).
  const filterBy = setter => e => { setter(e.target.value); setPage(0); };

  function applyFilters(f = {}) {
    setSearchInput(f.search || '');
    setSearch(f.search || '');
    setStatus(f.status || '');
    setNivel(f.nivel || '');
    setMeta(f.meta || '');
    setCountry(f.country || '');
    setState(f.state || '');
    setCity(f.city || '');
    setModule(f.module || '');
    setPage(0);
  }

  // Link vindo da página Segmentos (?segment=ID): aplica os filtros salvos.
  const segmentParam = searchParams.get('segment');
  useEffect(() => {
    if (!segmentParam || !segments.length) return;
    const seg = segments.find(x => x.id === segmentParam);
    if (seg) applyFilters(seg.filters);
    setSearchParams({}, { replace: true });
  }, [segmentParam, segments, setSearchParams]);

  async function handleSaveSegment() {
    const filters = { search, status, nivel, meta, country, state, city, module };
    const name = await prompt({ title: 'Salvar segmento', label: 'Nome do segmento (ex.: Iniciantes inativos)' });
    if (!name?.trim()) return;
    setSegmentMsg('');
    try {
      await createSegment({ name, filters, adminId: adminUser?.id });
      setSegments(await fetchSegments());
      setSegmentMsg(`Segmento "${name.trim()}" salvo.`);
    } catch (err) {
      setSegmentMsg(`Erro: ${err.message}`);
    }
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetchPage({ search, status, sort, nivel, meta, country, state, city, module, page, pageSize })
      .then(({ rows, total }) => { if (active) { rows.forEach(r => seenRows.current.set(r.id, r)); setUsers(rows); setTotal(total); } })
      .catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search, status, sort, nivel, meta, country, state, city, module, page, pageSize]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // Mesma barra no topo e no fim da tabela: com 50+ linhas, só no fim ninguém a encontra.
  const pager = total > 0 && (
    <div className="page-header">
      <p className="user-detail__meta">
        {total} usuário(s) · página {page + 1} de {totalPages}
      </p>
      <div className="actions-row">
        <select
          className="input" value={pageSize} aria-label="Usuários por página"
          onChange={e => { setPageSize(Number(e.target.value)); setPage(0); }}
        >
          {PAGE_SIZES.map(n => <option key={n} value={n}>{n} por página</option>)}
        </select>
        <button className="btn btn--small" disabled={page === 0} onClick={() => setPage(0)} aria-label="Primeira página">«</button>
        <button className="btn btn--small" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Anterior</button>
        <button className="btn btn--small" disabled={page + 1 >= totalPages} onClick={() => setPage(p => p + 1)}>Próxima</button>
        <button className="btn btn--small" disabled={page + 1 >= totalPages} onClick={() => setPage(totalPages - 1)} aria-label="Última página">»</button>
      </div>
    </div>
  );

  async function handleExport() {
    // Exporta a base filtrada inteira (não só a página atual), com o mesmo
    // filtro em vigor — pra isso vale a pena um limite bem alto em vez de
    // paginar N vezes.
    setExportMsg('');
    try {
      const { rows, total: all } = await fetchPage({ search, status, sort, nivel, meta, country, state, city, module, page: 0, pageSize: 10000 });
      downloadCsv('usuarios.csv', toCsv(rows, CSV_COLUMNS));
      // O servidor pode cortar a resposta: avisa em vez de entregar um CSV incompleto sem dizer.
      setExportMsg(exportCutNotice(rows.length, all));
    } catch (err) {
      setExportMsg(`Erro ao exportar: ${err.message}`);
    }
  }

  const selectedRows = [...selected].map(id => seenRows.current.get(id)).filter(Boolean);
  // Admins e a própria conta ficam fora de banir/desbanir em massa.
  const bannable = selectedRows.filter(u => !u.is_admin && u.id !== adminUser?.id).map(u => u.id);

  function handleExportSelected() {
    downloadCsv('usuarios-selecionados.csv', toCsv(selectedRows, CSV_COLUMNS));
  }

  async function handleBulk(label, confirmText, run) {
    if (confirmText && !await ask(confirmText)) return;
    setBulkBusy(true);
    setBulkMsg('');
    try {
      setBulkMsg(await run());
    } catch (err) {
      setBulkMsg(`Erro: ${err.message}`);
    } finally {
      setBulkBusy(false);
    }
  }

  const handleBulkBan = (action, verb, confirmText) => handleBulk(verb, confirmText, async () => {
    const res = await bulkAction(action, bannable);
    setSelected(new Set());
    setUsers(await fetchPage({ search, status, sort, nivel, meta, country, state, city, module, page, pageSize }).then(r => r.rows));
    return summarize(res, verb);
  });

  const handleBulkNotify = async () => {
    const res = await ask({
      title: 'Notificar selecionados',
      message: `A notificação vai para ${selected.size} usuário(s).`,
      confirmLabel: 'Continuar',
      fields: [
        { name: 'title', label: 'Título da notificação', required: true },
        { name: 'body', label: 'Mensagem', multiline: true, required: true },
      ],
    });
    if (!res || !res.title?.trim() || !res.body?.trim()) return;
    return handleBulk('Enviado', `Enviar para ${selected.size} usuário(s)?`, async () => {
      const data = await bulkNotify([...selected], { title: res.title.trim(), body: res.body.trim() });
      return `Enviado: ${data.sent} de ${data.targetCount} dispositivo(s).`;
    });
  };

  const visibleIds = users.map(u => u.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selected.has(id));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Usuários</h1>
          <p className="page-subtitle">Busque, filtre e acompanhe a base. Clique no nome para abrir a ficha completa.</p>
        </div>
        <div className="actions-row">
          <RequireArea area="segments" quiet>
            <button
              className="btn btn--small" onClick={handleSaveSegment}
              disabled={!hasFilters({ search, status, nivel, meta, country, state, city, module })}
              title="Guarda os filtros atuais como um segmento reutilizável"
            >
              Salvar segmento
            </button>
          </RequireArea>
          <button className="btn btn--small" onClick={handleExport} disabled={total === 0}>Exportar CSV</button>
        </div>
      </div>

      <div className="card users-filters">
        <input
          className="input users-filters__search"
          type="search" aria-label="Buscar usuário"
          placeholder="Buscar por nome, apelido ou e-mail…"
          value={searchInput}
          onChange={e => setSearchInput(e.target.value)}
        />
        <div className="users-filters__row">
          <select className="input" value={status} onChange={filterBy(setStatus)} aria-label="Status">
            {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select className="input" value={module} onChange={filterBy(setModule)} aria-label="Módulo">
            <option value="">Todos os módulos</option>
            <optgroup label="Módulo escolhido">
              {['musculacao', 'corrida', 'caminhada', 'ciclismo'].map(m => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
            </optgroup>
            <optgroup label="Já usou o módulo">
              {['uso_musculacao', 'uso_corrida', 'uso_caminhada', 'uso_ciclismo'].map(m => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
            </optgroup>
          </select>
          <select className="input" value={nivel} onChange={filterBy(setNivel)} aria-label="Nível">
            <option value="">Todos os níveis</option>
            {NIVEIS.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
          <select className="input" value={meta} onChange={filterBy(setMeta)} aria-label="Objetivo">
            <option value="">Todos os objetivos</option>
            {METAS.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          <select className="input" value={country} aria-label="País" onChange={e => { setCountry(e.target.value); setState(''); setCity(''); setPage(0); }}>
            <option value="">Todos os países</option>
            {countrySummary.map(c => (
              <option key={c.country || '__none'} value={c.country || '__none'}>
                {c.country ? `${flag(c.country)} ${countryName(c.country)}` : 'Sem localização'} ({c.users})
              </option>
            ))}
          </select>
          <select className="input" value={state} aria-label="Estado" onChange={e => { setState(e.target.value); setCity(''); setPage(0); }}>
            <option value="">Todos os estados</option>
            {placeOptions(places, 'state', { country }).map(o => <option key={o.value} value={o.value}>{o.value} ({o.users})</option>)}
          </select>
          <select className="input" value={city} onChange={filterBy(setCity)} aria-label="Cidade">
            <option value="">Todas as cidades</option>
            {placeOptions(places, 'city', { country, state }).map(o => <option key={o.value} value={o.value}>{o.value} ({o.users})</option>)}
          </select>
          <select className="input" value={sort} onChange={filterBy(setSort)} aria-label="Ordenar por">
            {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {segments.length > 0 && (
            <select className="input" value="" aria-label="Aplicar segmento" onChange={e => {
              const seg = segments.find(x => x.id === e.target.value);
              if (seg) applyFilters(seg.filters);
            }}>
              <option value="">Aplicar segmento…</option>
              {segments.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          )}
          {hasFilters({ search, status, nivel, meta, country, state, city, module }) && (
            <button type="button" className="btn btn--ghost btn--small" onClick={() => applyFilters()}>Limpar filtros</button>
          )}
        </div>
      </div>

      {countrySummary.length > 0 && (
        <div className="users-countries" role="region" aria-label="Usuários por país">
          <strong>Países:</strong>
          {countrySummary.map(c => (
            <span key={c.country || 'none'} className="badge">
              {c.country ? <><span aria-hidden="true">{flag(c.country)}</span> {countryName(c.country)}</> : 'Sem localização'} · {c.users}
            </span>
          ))}
        </div>
      )}

      {selected.size > 0 && (
        <div className="card actions-row" role="region" aria-label="Ações em massa">
          <strong>{selected.size} selecionado(s)</strong>
          <button className="btn btn--small" disabled={bulkBusy || !canNotify} onClick={handleBulkNotify}>Notificar</button>
          <button className="btn btn--small" disabled={bulkBusy} onClick={handleExportSelected}>Exportar seleção</button>
          <button
            className="btn btn--small" disabled={bulkBusy || !canWrite || bannable.length === 0}
            onClick={() => handleBulkBan('unban', 'Desbanidos', `Desbanir ${bannable.length} usuário(s)?`)}
          >Desbanir</button>
          <button
            className="btn btn--small btn--danger" disabled={bulkBusy || !canWrite || bannable.length === 0}
            title="Admins e a sua própria conta são ignorados"
            onClick={() => handleBulkBan('ban', 'Banidos', `Banir ${bannable.length} usuário(s)? Admins e a sua conta são ignorados.`)}
          >Banir</button>
          <button className="btn btn--ghost btn--small" disabled={bulkBusy} onClick={() => setSelected(new Set())}>Limpar seleção</button>
        </div>
      )}
      {exportMsg && <p className="form-msg form-msg--error" role="alert">{exportMsg}</p>}
      {bulkMsg && <p className={`form-msg ${bulkMsg.startsWith('Erro') ? 'form-msg--error' : 'form-msg--ok'}`} role={bulkMsg.startsWith('Erro') ? 'alert' : 'status'}>{bulkMsg}</p>}
      {segmentMsg && <p className={`form-msg ${segmentMsg.startsWith('Erro') ? 'form-msg--error' : 'form-msg--ok'}`} role={segmentMsg.startsWith('Erro') ? 'alert' : 'status'}>{segmentMsg}</p>}
      {loading && <Loading />}
      {error && <LoadError message={error} />}

      {!error && (!loading || users.length > 0) && (
        <div className={loading ? 'is-refreshing' : undefined} aria-busy={loading}>
          {pager}
          <div className="card users-card"><div className="table-wrap"><table className="resp-table users-table" aria-label="Usuários">
            <thead>
              <tr>
                <th scope="col">
                  <input
                    type="checkbox" aria-label="Selecionar todos da página"
                    checked={allVisibleSelected}
                    onChange={() => setSelected(sel => toggleAll(sel, visibleIds))}
                  />
                </th>
                <th scope="col">Usuário</th>
                <th scope="col">Peso alvo</th>
                <th scope="col">Nível / objetivo</th>
                <th scope="col">Último treino</th>
                <th scope="col" className="users-num">Treinos (30d)</th>
                <th scope="col">Fim do plano</th>
                <th scope="col">Criado em</th>
                <th scope="col">Último login</th>
                <th scope="col">País</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id}>
                  <td data-label="" className="users-table__check">
                    <input
                      type="checkbox" aria-label={`Selecionar ${u.email}`}
                      checked={selected.has(u.id)}
                      onChange={() => setSelected(sel => toggleId(sel, u.id))}
                    />
                  </td>
                  {/* nome (link para a ficha), status e e-mail; no celular é o topo do cartão */}
                  <td data-label="Usuário" className="users-table__head">
                    <div className="users-person">
                      <span className="users-avatar" aria-hidden="true">{initials(u)}</span>
                      <div className="users-person__info">
                        <Link className="users-table__name" to={`/users/${u.id}`}>
                          {[u.nome, u.sobrenome].filter(Boolean).join(' ') || u.email}
                        </Link>
                        {u.apelido && <span className="user-detail__meta"> ({u.apelido})</span>}
                        <span className="users-table__badges"><StatusBadges u={u} /></span>
                        <div className="user-detail__meta">{u.email}</div>
                      </div>
                    </div>
                  </td>
                  <td data-label="Peso alvo" className="hide-mobile">{u.peso_alvo ? `${u.peso_alvo} kg` : '—'}</td>
                  <td data-label="Nível / objetivo">{[u.nivel, u.meta].filter(Boolean).join(' · ') || '—'}</td>
                  <td data-label="Último treino">{formatDay(u.last_training)}</td>
                  <td data-label="Treinos (30d)" className="users-num"><strong>{u.trainings_30d}</strong></td>
                  <td data-label="Fim do plano">{formatDay(u.plan_end_date)}</td>
                  <td data-label="Criado em" className="hide-mobile">{formatDate(u.created_at, false)}</td>
                  <td data-label="Último login">{formatDate(u.last_sign_in_at)}</td>
                  <td data-label="País">{u.country ? <><span aria-hidden="true">{flag(u.country)}</span> {u.pais}</> : '—'}</td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr><td colSpan={10}><EmptyState icon="👥" label="Nenhum usuário encontrado." /></td></tr>
              )}
            </tbody>
          </table></div></div>

          {pager}
        </div>
      )}
    </div>
  );
}
