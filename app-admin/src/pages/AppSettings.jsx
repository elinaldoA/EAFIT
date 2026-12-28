import { useCallback, useEffect, useState } from 'react';
import { useConfirm } from '../context/confirmContext';
import { useAdminAuth } from '../context/useAdminAuth';
import {
  KNOWN_FLAGS, SPORT_MODULES, toggleModule, scheduledOpening, fetchModuleStats, fetchModuleBetaUsers, setModuleBeta, searchBetaCandidates, BANNER_LEVELS, fetchSettings, saveSetting, isValidLink, isValidMovedUrl, nextBannerVersion, bannerWindow,
  SEASON_THEMES, isValidSeasonWindow as isValidPeriod, seasonScheduleError, seasonStatus, seasonThemeLabel, sortPeriods, withDefaultPeriods,
} from '../lib/appSettings';
import { todayStr } from '../lib/community';
import { SEASON_CHANGE_EVENT, isAdminSeasonOff, setAdminSeasonOff } from '../lib/season';
import Loading from '../components/Loading';
import MinVersionCard from '../components/MinVersionCard';
import Panels from '../components/Panels';
import LoadError from '../components/LoadError';

function SectionMessage({ msg }) {
  if (!msg) return null;
  return <span className={`form-msg ${msg.startsWith('Erro') ? 'form-msg--error' : 'form-msg--ok'}`} role={msg.startsWith('Erro') ? 'alert' : 'status'}>{msg}</span>;
}

function MaintenanceCard({ saved, adminId, onSaved }) {
  const confirm = useConfirm();
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const dirty = draft.enabled !== saved.enabled || draft.message !== saved.message;

  async function handleSave() {
    if (draft.enabled && !saved.enabled
      && !await confirm({ title: 'Ligar a manutenção', message: 'Ligar a manutenção BLOQUEIA o app para todos os usuários, inclusive quem está usando agora.', confirmLabel: 'Ligar manutenção', danger: true, requireText: 'MANUTENÇÃO', reauth: true })) return;
    setBusy(true);
    setMsg('');
    try {
      await saveSetting('maintenance', { enabled: draft.enabled, message: draft.message.trim() }, adminId);
      setMsg('Salvo.');
      await onSaved();
    } catch (err) {
      setMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card stack" style={{ gap: 14, ...(saved.enabled ? { borderColor: 'var(--danger)' } : {}) }}>
      <div className="card-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="section-title" style={{ margin: 0 }}>
            Modo manutenção
            <span className={`badge ${saved.enabled ? 'badge--danger' : 'badge--ok'}`}>{saved.enabled ? 'app bloqueado' : 'desligado'}</span>
          </h2>
          <p className="user-detail__meta" style={{ margin: '4px 0 0' }}>
            Quando ligado, o app mostra uma tela de "voltamos em instantes" para todos. Use em migrações ou correções críticas.
            O app consulta esta configuração a cada 5 minutos e quando volta ao primeiro plano.
          </p>
        </div>
        <label className="switch-row">
          <input type="checkbox" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} />
          <span>Ligado</span>
        </label>
      </div>
      <label className="field">
        <span className="field__label">Mensagem exibida (opcional)</span>
        <textarea
          className="input" rows={2} maxLength={200} value={draft.message}
          placeholder="Estamos fazendo uma manutenção rápida. Voltamos às 14h."
          onChange={e => setDraft({ ...draft, message: e.target.value })}
        />
      </label>
      <div className="actions-row">
        <button className={`btn btn--small ${draft.enabled ? 'btn--danger' : 'btn--primary'}`} disabled={busy || !dirty} onClick={handleSave}>Salvar</button>
        <button className="btn btn--ghost btn--small" disabled={busy || !dirty} onClick={() => { setDraft(saved); setMsg(''); }}>Desfazer</button>
        <SectionMessage msg={msg} />
      </div>
    </div>
  );
}

function BannerCard({ saved, adminId, onSaved }) {
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const dirty = ['enabled', 'message', 'level', 'linkUrl', 'linkLabel', 'startsOn', 'endsOn'].some(k => (draft[k] || '') !== (saved[k] || ''));
  const linkOk = isValidLink(draft.linkUrl);
  const periodOk = !draft.startsOn || !draft.endsOn || draft.startsOn <= draft.endsOn;
  const valid = linkOk && periodOk && (!draft.enabled || draft.message.trim());
  const live = saved.enabled && saved.message;
  const period = bannerWindow(saved, todayStr());
  const statusLabel = !live ? 'desligado' : period === 'agendado' ? 'agendado' : period === 'encerrado' ? 'período encerrado' : 'no ar';

  async function handleSave() {
    setBusy(true);
    setMsg('');
    try {
      const next = {
        enabled: draft.enabled, message: draft.message.trim(), level: draft.level,
        linkUrl: draft.linkUrl.trim(), linkLabel: draft.linkLabel.trim(),
        startsOn: draft.startsOn || '', endsOn: draft.endsOn || '',
      };
      await saveSetting('banner', { ...next, version: nextBannerVersion(saved, next) }, adminId);
      setMsg('Salvo.');
      await onSaved();
    } catch (err) {
      setMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card stack" style={{ gap: 14 }}>
      <div className="card-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="section-title" style={{ margin: 0 }}>
            Aviso no app
            <span className={`badge ${statusLabel === 'no ar' ? 'badge--ok' : 'badge--warning'}`}>{statusLabel}</span>
          </h2>
          <p className="user-detail__meta" style={{ margin: '4px 0 0' }}>
            Faixa no topo do app para comunicar novidades ou avisos. O usuário pode fechar; ao editar o aviso, ele volta a aparecer para todos.
          </p>
        </div>
        <label className="switch-row">
          <input type="checkbox" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} />
          <span>No ar</span>
        </label>
      </div>

      <label className="field">
        <span className="field__label">Mensagem</span>
        <input className="input" maxLength={160} value={draft.message} onChange={e => setDraft({ ...draft, message: e.target.value })} />
      </label>

      <div className="form-grid">
        <label className="field">
          <span className="field__label">Tipo</span>
          <select className="input" value={draft.level} onChange={e => setDraft({ ...draft, level: e.target.value })}>
            {BANNER_LEVELS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Link (opcional, https://… ou /caminho)</span>
          <input className="input" value={draft.linkUrl} onChange={e => setDraft({ ...draft, linkUrl: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Texto do link</span>
          <input className="input" maxLength={30} placeholder="Saiba mais" value={draft.linkLabel} onChange={e => setDraft({ ...draft, linkLabel: e.target.value })} />
        </label>
      </div>
      {!linkOk && <p className="form-msg form-msg--error" role="alert">O link precisa começar com https://, http:// ou /.</p>}

      <div className="form-grid">
        <label className="field">
          <span className="field__label">Mostrar a partir de (opcional)</span>
          <input className="input" type="date" value={draft.startsOn || ''} onChange={e => setDraft({ ...draft, startsOn: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Mostrar até (opcional)</span>
          <input className="input" type="date" value={draft.endsOn || ''} onChange={e => setDraft({ ...draft, endsOn: e.target.value })} />
        </label>
      </div>
      {!periodOk && <p className="form-msg form-msg--error" role="alert">A data final não pode ser antes da inicial.</p>}

      <div className={`banner-preview banner-preview--${draft.level}`} aria-label="Pré-visualização">
        <span>
          {draft.message.trim() || 'Escreva a mensagem para ver a prévia.'}
          {draft.linkUrl.trim() && linkOk && <strong> {draft.linkLabel.trim() || 'Saiba mais'}</strong>}
        </span>
        <span aria-hidden="true">×</span>
      </div>

      <div className="actions-row">
        <button className="btn btn--primary btn--small" disabled={busy || !dirty || !valid} onClick={handleSave}>Salvar</button>
        <button className="btn btn--ghost btn--small" disabled={busy || !dirty} onClick={() => { setDraft(saved); setMsg(''); }}>Desfazer</button>
        <SectionMessage msg={msg} />
      </div>
    </div>
  );
}

// Libera o módulo só para contas escolhidas (teste fechado), sem ligar para todos.
function BetaUsers({ module, name }) {
  const [users, setUsers] = useState(null);
  const [term, setTerm] = useState('');
  const [found, setFound] = useState([]);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    try { setUsers(await fetchModuleBetaUsers(module)); }
    catch (err) { setMsg(`Erro: ${err.message}`); setUsers([]); }
  }, [module]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (term.trim().length < 3) { setFound([]); return undefined; }
    let alive = true;
    const id = setTimeout(() => {
      searchBetaCandidates(term).then(r => { if (alive) setFound(r); }).catch(err => { if (alive) setMsg(`Erro: ${err.message}`); });
    }, 300);
    return () => { alive = false; clearTimeout(id); };
  }, [term]);

  async function change(user, on) {
    setBusyId(user.id); setMsg('');
    try {
      await setModuleBeta(user.id, module, on);
      setMsg(on ? `${user.email} liberado. Vale na próxima renovação da sessão (até 1 hora) ou num novo login.` : `${user.email} sem acesso.`);
      if (on) { setTerm(''); setFound([]); }
      await load();
    } catch (err) {
      setMsg(`Erro: ${err.message}`);
    } finally {
      setBusyId('');
    }
  }

  const has = new Set((users || []).map(u => u.id));
  return (
    <div className="stack" style={{ gap: 6, marginTop: 8 }}>
      <strong>{name}: liberar só para algumas contas</strong>
      <div className="user-detail__meta">Funciona mesmo com o módulo desligado para todos: quem estiver na lista vê o seletor de esporte. O botão "Ligar para todos" acima libera para todo mundo.</div>
      <input
        className="input" type="search" placeholder="Buscar conta por nome ou e-mail (3 letras ou mais)"
        value={term} onChange={e => setTerm(e.target.value)} aria-label={`Buscar conta para liberar o ${name}`}
      />
      {found.map(u => (
        <div className="flag-row" key={u.id}>
          <div><strong>{u.name}</strong><div className="user-detail__meta">{u.email}</div></div>
          <button className="btn btn--primary btn--small" disabled={busyId === u.id || has.has(u.id)} onClick={() => change(u, true)}>
            {has.has(u.id) ? 'Já liberada' : 'Liberar'}
          </button>
        </div>
      ))}
      <div className="user-detail__meta">{users === null ? 'Carregando…' : `${users.length} conta(s) com acesso liberado`}</div>
      {(users || []).map(u => (
        <div className="flag-row" key={u.id}>
          <div><strong>{u.name}</strong><div className="user-detail__meta">{u.email}</div></div>
          <button className="btn btn--ghost btn--small" disabled={busyId === u.id} onClick={() => change(u, false)}>Tirar acesso</button>
        </div>
      ))}
      <SectionMessage msg={msg} />
    </div>
  );
}

function ModulesCard({ saved, adminId, onSaved }) {
  const confirm = useConfirm();
  const [busyKey, setBusyKey] = useState('');
  const [msg, setMsg] = useState('');
  const [stats, setStats] = useState(null);

  useEffect(() => {
    fetchModuleStats().then(setStats).catch(err => setMsg(`Erro nos números: ${err.message}`));
  }, []);

  async function toggle(key, on) {
    setBusyKey(key);
    setMsg('');
    try {
      await saveSetting('modules', { enabled: toggleModule(saved.enabled, key, on) }, adminId);
      setMsg(on ? 'Liberado. Aparece no app na próxima leitura da configuração (até 5 minutos).' : 'Desligado. Quem já estava no módulo volta para a musculação.');
      await onSaved();
    } catch (err) {
      setMsg(`Erro: ${err.message}`);
    } finally {
      setBusyKey('');
    }
  }

  const base = stats?.musculacao;
  return (
    <div className="card stack" style={{ gap: 6 }}>
      <h2 className="section-title">Módulos de esporte</h2>
      <p className="user-detail__meta" style={{ margin: '0 0 8px' }}>
        Cada esporte é uma versão do app com marca EAFIT. Desligado, ninguém vê o módulo (nem o seletor de esporte); as corridas já registradas continuam salvas.
      </p>
      {base && <div className="user-detail__meta">🏋️ Musculação: {base.users} contas · {base.new30} novas em 30 dias</div>}
      {SPORT_MODULES.map(m => {
        const on = saved.enabled.includes(m.key);
        const s = stats?.[m.key];
        return (
          <div className="flag-row" key={m.key}>
            <div>
              <strong>{m.label}</strong>
              <div className="user-detail__meta">{m.hint}</div>
              {m.key === 'caminhada' && stats && (
                <div className="user-detail__meta">
                  {s?.users || 0} contas no módulo · {s?.runners30 || 0} caminharam em 30 dias · {s?.runs30 || 0} caminhadas · {(s?.km30 || 0).toLocaleString('pt-BR')} km
                </div>
              )}
              {m.key === 'ciclismo' && stats && (
                <div className="user-detail__meta">
                  {s?.users || 0} contas no módulo · {s?.runners30 || 0} pedalaram em 30 dias · {s?.runs30 || 0} pedais · {(s?.km30 || 0).toLocaleString('pt-BR')} km
                </div>
              )}
              {m.key === 'corrida' && stats && (
                <div className="user-detail__meta">
                  {s?.users || 0} contas no módulo · {s?.program || 0} com programa ·
                  {' '}{(s?.runners30 || 0) + (base?.runners30 || 0)} correram em 30 dias · {(s?.runs30 || 0) + (base?.runs30 || 0)} corridas · {((s?.km30 || 0) + (base?.km30 || 0)).toLocaleString('pt-BR')} km
                </div>
              )}
            </div>
            <div className="stack" style={{ gap: 4, alignItems: 'flex-end' }}>
              <span className="user-detail__meta">{on ? '🟢 Liberado para todos' : '⚪ Desligado para todos'}</span>
              {!on && scheduledOpening(m) && <span className="user-detail__meta">{scheduledOpening(m)}</span>}
              {on ? (
                <button className="btn btn--ghost btn--small" disabled={busyKey === m.key} onClick={() => toggle(m.key, false)}>Desligar para todos</button>
              ) : (
                <button
                  className="btn btn--primary btn--small" disabled={busyKey === m.key}
                  onClick={async () => { if (await confirm(`Ligar "${m.label}" para todos? Qualquer pessoa poderá escolher o módulo no cadastro e no Perfil.`)) toggle(m.key, true); }}
                >Ligar para todos</button>
              )}
            </div>
          </div>
        );
      })}
      {SPORT_MODULES.map(m => <BetaUsers key={m.key} module={m.key} name={m.name} />)}
      <SectionMessage msg={msg} />
    </div>
  );
}

function FlagsCard({ saved, adminId, onSaved }) {
  const [busyKey, setBusyKey] = useState('');
  const [msg, setMsg] = useState('');

  async function toggle(key, on) {
    setBusyKey(key);
    setMsg('');
    try {
      await saveSetting('flags', { ...saved, [key]: on }, adminId);
      setMsg('Salvo.');
      await onSaved();
    } catch (err) {
      setMsg(`Erro: ${err.message}`);
    } finally {
      setBusyKey('');
    }
  }

  return (
    <div className="card stack" style={{ gap: 6 }}>
      <h2 className="section-title">Recursos do app</h2>
      <p className="user-detail__meta" style={{ margin: '0 0 8px' }}>
        Desligue um recurso sem publicar uma nova versão do app. Vale na próxima leitura da configuração (até 5 minutos).
      </p>
      {KNOWN_FLAGS.map(f => {
        const on = saved[f.key] !== false;
        return (
          <div className="flag-row" key={f.key}>
            <div>
              <strong>{f.label}</strong>
              <div className="user-detail__meta">{f.hint}</div>
            </div>
            <label className="switch-row">
              <input type="checkbox" checked={on} disabled={busyKey === f.key} onChange={e => toggle(f.key, e.target.checked)} />
              <span>{on ? 'Ligado' : 'Desligado'}</span>
            </label>
          </div>
        );
      })}
      <SectionMessage msg={msg} />
    </div>
  );
}

function MovedCard({ saved, adminId, onSaved }) {
  const confirm = useConfirm();
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const dirty = draft.enabled !== saved.enabled || draft.url !== saved.url;
  const urlOk = isValidMovedUrl(draft.url);
  const valid = urlOk || (!draft.enabled && !draft.url.trim());

  async function handleSave() {
    if (draft.enabled && !saved.enabled
      && !await confirm({ title: 'Ligar a mudança de endereço', message: 'Ligar a mudança de endereço BLOQUEIA o app para quem abrir por qualquer endereço diferente do novo. Confirme que o endereço novo já está no ar.', confirmLabel: 'Ligar mudança', danger: true, requireText: 'MUDAR', reauth: true })) return;
    setBusy(true);
    setMsg('');
    try {
      await saveSetting('moved', { enabled: draft.enabled, url: draft.url.trim() }, adminId);
      setMsg('Salvo.');
      await onSaved();
    } catch (err) {
      setMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card stack" style={{ gap: 14, ...(saved.enabled ? { borderColor: 'var(--danger)' } : {}) }}>
      <div className="card-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="section-title" style={{ margin: 0 }}>
            Mudança de endereço
            <span className={`badge ${saved.enabled ? 'badge--danger' : 'badge--ok'}`}>{saved.enabled ? 'endereço antigo bloqueado' : 'desligado'}</span>
          </h2>
          <p className="user-detail__meta" style={{ margin: '4px 0 0' }}>
            Quando ligado, quem abrir o app por um endereço diferente do novo vê a tela "O EAFIT mudou de endereço" com um botão para o endereço abaixo.
            Quem já está no endereço novo não vê nada. Ligue só depois que o endereço novo estiver funcionando.
          </p>
        </div>
        <label className="switch-row">
          <input type="checkbox" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} />
          <span>Ligado</span>
        </label>
      </div>
      <label className="field">
        <span className="field__label">Endereço novo do app (https://…)</span>
        <input className="input" placeholder="https://eafit.com.br/app/" value={draft.url} onChange={e => setDraft({ ...draft, url: e.target.value })} />
      </label>
      {!valid && <p className="form-msg form-msg--error" role="alert">Informe o endereço completo, começando com https://.</p>}
      <div className="actions-row">
        <button className={`btn btn--small ${draft.enabled ? 'btn--danger' : 'btn--primary'}`} disabled={busy || !dirty || !valid} onClick={handleSave}>Salvar</button>
        <button className="btn btn--ghost btn--small" disabled={busy || !dirty} onClick={() => { setDraft(saved); setMsg(''); }}>Desfazer</button>
        <SectionMessage msg={msg} />
      </div>
    </div>
  );
}

const PERIOD_STATUS = { agendado: ['badge--warning', 'agendado'], no_ar: ['badge--ok', 'no ar'], encerrado: ['', 'encerrado'] };

function SeasonCard({ saved, adminId, onSaved, today }) {
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [panelOff, setPanelOff] = useState(isAdminSeasonOff);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const error = seasonScheduleError(draft);
  const status = seasonStatus(saved, today);
  const STATUS = {
    desligado: ['', 'desligado'],
    no_ar: ['badge--ok', `no ar: ${seasonThemeLabel(status.theme)}`],
    agendado: ['badge--warning', 'agendado'],
    encerrado: ['', 'encerrado'],
  };

  const setPeriod = (i, patch) => setDraft({ ...draft, periods: draft.periods.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const removePeriod = i => setDraft({ ...draft, periods: draft.periods.filter((_, j) => j !== i) });
  function addPeriod() {
    // Sugere o tema seguinte ao último da lista, na ordem do calendário.
    const last = SEASON_THEMES.findIndex(s => s.value === draft.periods.at(-1)?.theme);
    const theme = SEASON_THEMES[(last + 1) % SEASON_THEMES.length].value;
    setDraft({ ...draft, periods: [...draft.periods, { theme, startsOn: '', endsOn: '' }] });
  }

  const year = Number(today.slice(0, 4));
  function fillYear(y) {
    const { periods, added } = withDefaultPeriods(draft.periods, y, today);
    setDraft({ ...draft, periods });
    setMsg(added ? `${added} período(s) de ${y} adicionado(s). Confira as datas e salve.` : `Nada novo para agendar em ${y}.`);
  }

  async function handleSave() {
    setBusy(true);
    setMsg('');
    try {
      await saveSetting('season', { enabled: draft.enabled, periods: sortPeriods(draft.periods) }, adminId);
      window.dispatchEvent(new Event(SEASON_CHANGE_EVENT));
      setMsg('Salvo.');
      await onSaved();
    } catch (err) {
      setMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card stack" style={{ gap: 14 }}>
      <div className="card-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="section-title" style={{ margin: 0 }}>
            Tema de temporada
            <span className={`badge ${STATUS[status.key][0]}`}>{STATUS[status.key][1]}</span>
          </h2>
          <p className="user-detail__meta" style={{ margin: '4px 0 0' }}>
            Decoração leve no app e no site (faixa do tema, detalhes de cor, card de compartilhar e falas do treinador por voz).
            Agende um período por tema: o app passa de um para o outro sozinho e tudo some depois do último, mesmo em app antigo em cache.
            Cada pessoa pode desligar no Perfil.
            Cada tema tem uma conquista com datas fixas por ano, independentes destes períodos (a faixa do tema no app explica a regra).
            "Preencher" sugere a agenda do ano, com Carnaval e Páscoa nas datas certas, sem mexer no que já está agendado.
          </p>
        </div>
        <label className="switch-row">
          <input type="checkbox" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} />
          <span>Ligado</span>
        </label>
      </div>
      {draft.periods.map((p, i) => {
        const live = isValidPeriod(p) ? bannerWindow(p, today) : '';
        return (
          <div key={i} className="form-grid" style={{ alignItems: 'end' }}>
            <label className="field">
              <span className="field__label">
                Tema {live && <span className={`badge ${PERIOD_STATUS[live][0]}`}>{PERIOD_STATUS[live][1]}</span>}
              </span>
              <select className="input" value={p.theme} onChange={e => setPeriod(i, { theme: e.target.value })}>
                {SEASON_THEMES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="field__label">Começa em</span>
              <input type="date" className="input" value={p.startsOn} onChange={e => setPeriod(i, { startsOn: e.target.value })} />
            </label>
            <label className="field">
              <span className="field__label">Termina em (inclusive)</span>
              <input type="date" className="input" value={p.endsOn} onChange={e => setPeriod(i, { endsOn: e.target.value })} />
            </label>
            <button type="button" className="btn btn--ghost btn--small" onClick={() => removePeriod(i)} aria-label={`Remover período ${i + 1}`}>
              Remover
            </button>
          </div>
        );
      })}
      <div className="actions-row">
        <button type="button" className="btn btn--ghost btn--small" onClick={addPeriod}>+ Adicionar período</button>
        <button type="button" className="btn btn--ghost btn--small" onClick={() => fillYear(year)}>Preencher {year}</button>
        <button type="button" className="btn btn--ghost btn--small" onClick={() => fillYear(year + 1)}>Preencher {year + 1}</button>
      </div>
      {error && <p className="form-msg form-msg--error" role="alert">{error}</p>}
      <label className="switch-row">
        <input type="checkbox" checked={!panelOff} onChange={e => { setPanelOff(!e.target.checked); setAdminSeasonOff(!e.target.checked); }} />
        <span>Mostrar o tema também neste painel (só neste navegador)</span>
      </label>
      <div className="actions-row">
        <button className="btn btn--primary btn--small" disabled={busy || !dirty || !!error} onClick={handleSave}>Salvar</button>
        <button className="btn btn--ghost btn--small" disabled={busy || !dirty} onClick={() => { setDraft(saved); setMsg(''); }}>Desfazer</button>
        <SectionMessage msg={msg} />
      </div>
    </div>
  );
}

export default function AppSettings() {
  const { adminUser } = useAdminAuth();
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setSettings(await fetchSettings());
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error) return <LoadError message={error} />;
  if (!settings) return <Loading />;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Configurações do app</h1>
          <p className="page-subtitle">Controles que mudam o comportamento do app dos usuários sem publicar uma nova versão. Toda alteração fica registrada na Auditoria.</p>
        </div>
      </div>
      <Panels label="Grupo de configurações" panels={[
        { key: 'avisos', label: 'Avisos', content: <>
          <MaintenanceCard key={`m-${JSON.stringify(settings.maintenance)}`} saved={settings.maintenance} adminId={adminUser?.id} onSaved={load} />
          <BannerCard key={`b-${settings.banner.version}-${settings.banner.enabled}`} saved={settings.banner} adminId={adminUser?.id} onSaved={load} />
        </> },
        { key: 'recursos', label: 'Módulos e recursos', content: <>
          <ModulesCard saved={settings.modules} adminId={adminUser?.id} onSaved={load} />
          <FlagsCard saved={settings.flags} adminId={adminUser?.id} onSaved={load} />
        </> },
        { key: 'versao', label: 'Versão e endereço', content: <>
          <MinVersionCard key={`v-${JSON.stringify(settings.minVersion)}`} saved={settings.minVersion} adminId={adminUser?.id} onSaved={load} />
          <MovedCard key={`mv-${JSON.stringify(settings.moved)}`} saved={settings.moved} adminId={adminUser?.id} onSaved={load} />
        </> },
        { key: 'temporada', label: 'Temporada', content: (
          <SeasonCard key={`s-${JSON.stringify(settings.season)}`} saved={settings.season} adminId={adminUser?.id} onSaved={load} today={todayStr()} />
        ) },
      ]} />
    </div>
  );
}
