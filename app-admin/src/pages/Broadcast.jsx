import { useCallback, useEffect, useState } from 'react';
import { db } from '../lib/supabase';
import { emailResult, testResult } from '../lib/broadcastResult';
import { useAdminAuth } from '../context/useAdminAuth';
import { fetchUsers } from '../lib/users';
import EmptyState from '../components/EmptyState';
import MessageEditor from '../components/MessageEditor';
import { Link, useSearchParams } from 'react-router-dom';
import { READY_SEGMENTS, fetchSegments, resolveSegment } from '../lib/segments';
import { softFail } from '../lib/softFail';
import { useConfirm, usePrompt } from '../context/confirmContext';
import { useLatest } from '../lib/useLatest';
import { invokeFunction } from '../lib/invokeFunction';

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('pt-BR');
}

// datetime-local não aceita segundos/timezone — formata pro fuso local do
// navegador do admin, que é o de referência aqui (não o do usuário alvo).
function toLocalInputValue(date) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function Broadcast() {
  const ask = useConfirm();
  const prompt = usePrompt();
  const { adminUser } = useAdminAuth();
  const [users, setUsers] = useState([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [scope, setScope] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [scheduleAt, setScheduleAt] = useState('');
  // Também por e-mail: só no envio imediato (o agendado segue só por push).
  const [alsoEmail, setAlsoEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [pending, setPending] = useState([]);
  const [segments, setSegments] = useState([]);
  const [segmentId, setSegmentId] = useState('');
  const [segmentBusy, setSegmentBusy] = useState(false);
  const [templates, setTemplates] = useState(null); // null = tabela ainda não existe (migration pendente)
  const [templateId, setTemplateId] = useState('');
  const [searchParams] = useSearchParams();
  const [userSearch, setUserSearch] = useState('');
  const nextSegment = useLatest();

  const loadExtras = useCallback(async () => {
    const { data, error } = await db.from('scheduled_broadcasts').select('id, title, body, scheduled_at, target_user_ids')
      .is('sent_at', null).order('scheduled_at', { ascending: true });
    if (error) throw error;
    setPending(data || []);
  }, []);

  // Depois de enviar, falha ao atualizar a lista não pode parecer falha no envio
  // (o admin mandaria de novo).
  const refreshExtras = useCallback(() => loadExtras().catch(softFail('Notificações: extras')), [loadExtras]);

  const loadTemplates = useCallback(async () => {
    const { data, error } = await db.from('broadcast_templates')
      .select('id, name, title, body').order('name', { ascending: true });
    setTemplates(error ? null : data || []);
  }, []);

  useEffect(() => {
    loadTemplates().catch(softFail('Notificações: modelos'));
  }, [loadTemplates]);

  useEffect(() => {
    fetchUsers().then(setUsers).catch(softFail('Notificações: usuários'));
    loadExtras().catch(softFail('Notificações: extras'));
  }, [loadExtras]);

  // Resolve o segmento na hora (a base muda) e usa os ids como destinatários.
  const pickSegment = useCallback(async (id, list) => {
    const isLatest = nextSegment();
    setSegmentId(id);
    setSelectedIds([]);
    setSegmentBusy(false);
    const seg = [...READY_SEGMENTS, ...(list || segments)].find(x => x.id === id);
    if (!seg) return;
    setSegmentBusy(true);
    try {
      // Se o admin já trocou de segmento (ou de destinatários), a resposta não vale mais.
      const ids = await resolveSegment(seg);
      if (isLatest()) setSelectedIds(ids);
    } catch (err) {
      if (isLatest()) setMsg(`Erro: ${err.message}`);
    } finally {
      if (isLatest()) setSegmentBusy(false);
    }
  }, [segments, nextSegment]);

  function chooseScope(next) {
    nextSegment();
    setScope(next);
    setSelectedIds([]);
    setSegmentId('');
    setSegmentBusy(false);
  }

  useEffect(() => {
    fetchSegments().then(list => {
      setSegments(list);
      const fromUrl = searchParams.get('segment');
      if (fromUrl && [...READY_SEGMENTS, ...list].some(x => x.id === fromUrl)) {
        setScope('segment');
        pickSegment(fromUrl, list);
      }
    }).catch(softFail('Notificações: segmentos'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleUser(id) {
    setSelectedIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (scope !== 'all' && selectedIds.length === 0) {
      setMsg(scope === 'segment' ? 'Erro: o segmento está vazio ou não foi escolhido.' : 'Erro: selecione ao menos um usuário.');
      return;
    }
    const isScheduled = !!scheduleAt;
    const scheduledDate = isScheduled ? new Date(scheduleAt) : null;
    if (isScheduled && scheduledDate <= new Date()) {
      setMsg('Erro: o agendamento precisa ser num horário futuro.');
      return;
    }

    if (!await ask(
      isScheduled
        ? `Agendar notificação para ${formatDate(scheduledDate)}, ${scope === 'all' ? 'TODOS os usuários' : `${selectedIds.length} usuário(s) ${scope === 'segment' ? 'do segmento' : 'selecionado(s)'}`}?`
        : (scope === 'all' ? 'Enviar notificação para TODOS os usuários?' : `Enviar notificação para ${selectedIds.length} usuário(s) selecionado(s)?`)
    )) return;

    setBusy(true);
    setMsg('');
    try {
      if (isScheduled) {
        const { error } = await db.from('scheduled_broadcasts').insert({
          title, body,
          target_user_ids: scope !== 'all' ? selectedIds : null,
          scheduled_at: scheduledDate.toISOString(),
          created_by: adminUser.id,
        });
        if (error) throw error;
        setMsg('Notificação agendada.');
        await refreshExtras();
      } else {
        const { data, error } = await invokeFunction('admin-broadcast', {
          body: { title, body, targetUserIds: scope !== 'all' ? selectedIds : undefined, email: alsoEmail ? 'aviso' : undefined },
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        setMsg(`Enviado: ${data.sent} de ${data.targetCount} dispositivo(s).${emailResult(data)}`);
        await refreshExtras();
      }
      setTitle('');
      setBody('');
      setSelectedIds([]);
      setScheduleAt('');
      setAlsoEmail(false);
    } catch (err) {
      setMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  function applyTemplate(id) {
    setTemplateId(id);
    const t = (templates || []).find(x => x.id === id);
    if (t) { setTitle(t.title); setBody(t.body); }
  }

  async function saveTemplate() {
    if (!title.trim() || !body.trim()) { setMsg('Erro: preencha título e mensagem para salvar o modelo.'); return; }
    const name = await prompt({ title: 'Salvar modelo', label: 'Nome do modelo', defaultValue: title.trim().slice(0, 60) });
    if (!name || !name.trim()) return;
    const { error } = await db.from('broadcast_templates').insert({
      name: name.trim().slice(0, 60), title: title.trim(), body: body.trim(), created_by: adminUser.id,
    });
    if (error) { setMsg(`Erro: ${error.message}`); return; }
    setMsg('Modelo salvo.');
    await loadTemplates();
  }

  async function deleteTemplate() {
    const t = (templates || []).find(x => x.id === templateId);
    if (!t || !await ask(`Apagar o modelo "${t.name}"?`)) return;
    const { error } = await db.from('broadcast_templates').delete().eq('id', t.id);
    if (error) { setMsg(`Erro: ${error.message}`); return; }
    setTemplateId('');
    await loadTemplates();
  }

  // Teste seguro: manda só para o próprio admin (precisa ter push ativo num
  // aparelho) e mantém o formulário preenchido para o envio de verdade.
  async function handleSendToMe() {
    if (!title.trim() || !body.trim()) { setMsg('Erro: preencha título e mensagem.'); return; }
    setBusy(true);
    setMsg('');
    try {
      const { data, error } = await invokeFunction('admin-broadcast', {
        body: { title, body, targetUserIds: [adminUser.id], email: alsoEmail ? 'aviso' : undefined },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setMsg(testResult(data));
      await refreshExtras();
    } catch (err) {
      setMsg(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function cancelScheduled(id) {
    if (!await ask('Cancelar esta notificação agendada?')) return;
    const { error } = await db.from('scheduled_broadcasts').delete().eq('id', id);
    if (error) { setMsg(`Erro: não foi possível cancelar o agendamento (${error.message}).`); return; }
    setMsg('Agendamento cancelado.');
    await refreshExtras();
  }

  const term = userSearch.trim().toLowerCase();
  const listed = term
    ? users.filter(u => [u.email, u.nome, u.sobrenome, u.apelido].filter(Boolean).join(' ').toLowerCase().includes(term))
    : users;

  return (
    <div className="stack">
      <div className="page-header">
        <h1 className="page-title">Notificações</h1>
      </div>

      <form className="card stack" onSubmit={handleSubmit}>
        {templates !== null && (
          <div className="field">
            <span className="field__label">Modelo de mensagem</span>
            <div className="actions-row">
              <select className="input" value={templateId} onChange={e => applyTemplate(e.target.value)}>
                <option value="">{templates.length ? 'Escolha um modelo…' : 'Nenhum modelo salvo ainda'}</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <button type="button" className="btn btn--ghost btn--small" onClick={saveTemplate}>Salvar como modelo</button>
              {templateId && <button type="button" className="btn btn--ghost btn--small" onClick={deleteTemplate}>Apagar modelo</button>}
            </div>
          </div>
        )}
        <MessageEditor title={title} body={body} onTitle={setTitle} onBody={setBody} users={users} email={alsoEmail && !scheduleAt} />

        <div className="field">
          <span className="field__label">Destinatários</span>
          <div className="actions-row">
            <label><input type="radio" checked={scope === 'all'} onChange={() => chooseScope('all')} /> Todos os usuários</label>
            <label><input type="radio" checked={scope === 'specific'} onChange={() => chooseScope('specific')} /> Selecionar usuários</label>
            <label><input type="radio" checked={scope === 'segment'} onChange={() => chooseScope('segment')} /> Segmento</label>
          </div>
        </div>

        {scope === 'segment' && (
          <div className="field">
            <select className="input" value={segmentId} onChange={e => pickSegment(e.target.value)}>
              <option value="">Escolha um segmento…</option>
              <optgroup label="Grupos prontos">
                {READY_SEGMENTS.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </optgroup>
              {segments.length > 0 && (
                <optgroup label="Segmentos salvos">
                  {segments.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                </optgroup>
              )}
            </select>
            {segmentId && (
              <span className="user-detail__meta">
                {segmentBusy
                  ? 'Calculando…'
                  : `${selectedIds.length} usuário(s) no segmento hoje. O push chega a quem tem notificação ativa; marque "Enviar também por e-mail" para alcançar os demais.`}
              </span>
            )}
          </div>
        )}

        {scope === 'specific' && (
          <div className="field">
            <div className="actions-row">
              <input
                className="input search-input" type="search" aria-label="Filtrar destinatários" placeholder="Filtrar por nome ou e-mail…"
                value={userSearch} onChange={e => setUserSearch(e.target.value)}
              />
              <span className="user-detail__meta" role="status">{selectedIds.length} selecionado(s) de {users.length}</span>
              {selectedIds.length > 0 && <button type="button" className="btn btn--ghost btn--small" onClick={() => setSelectedIds([])}>Limpar seleção</button>}
            </div>
            <div className="card recipient-list">
              {listed.map(u => (
                <label key={u.id} className="recipient-list__item">
                  <input type="checkbox" checked={selectedIds.includes(u.id)} onChange={() => toggleUser(u.id)} />
                  {u.email}
                </label>
              ))}
              {listed.length === 0 && <span className="user-detail__meta">Ninguém com esse filtro.</span>}
            </div>
          </div>
        )}

        <label className="field">
          <span className="field__label">Agendar para (deixe em branco pra enviar agora)</span>
          <input
            className="input" type="datetime-local" value={scheduleAt}
            min={toLocalInputValue(new Date())}
            onChange={e => setScheduleAt(e.target.value)}
          />
        </label>

        <label style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
          <input
            type="checkbox" checked={alsoEmail && !scheduleAt} disabled={!!scheduleAt}
            onChange={e => setAlsoEmail(e.target.checked)}
          />
          <span>
            Enviar também por e-mail{' '}
            <span className="field__label">
              {scheduleAt
                ? '(indisponível no envio agendado)'
                : '(só para quem aceita e-mails de novidades; até 300 por envio)'}
            </span>
          </span>
        </label>

        {msg && <p className={`form-msg ${msg.startsWith('Erro') ? 'form-msg--error' : 'form-msg--ok'}`} role={msg.startsWith('Erro') ? 'alert' : 'status'}>{msg}</p>}

        <div className="actions-row">
          <button className="btn btn--primary" type="submit" disabled={busy || segmentBusy}>
            {busy ? 'Enviando…' : (scheduleAt ? 'Agendar notificação' : 'Enviar notificação agora')}
          </button>
          <button className="btn btn--ghost" type="button" disabled={busy} onClick={handleSendToMe}>
            Enviar só para mim (teste)
          </button>
        </div>
      </form>

      <section>
        <h2 className="section-title">Agendadas</h2>
        {pending.length === 0 && <EmptyState icon="🗓️" label="Nenhuma notificação agendada." />}
        {pending.length > 0 && (
          <table className="resp-table" aria-label="Agendadas">
            <thead><tr><th scope="col">Quando</th><th scope="col">Título</th><th scope="col">Destinatários</th><th scope="col"></th></tr></thead>
            <tbody>
              {pending.map(p => (
                <tr key={p.id}>
                  <td data-label="Quando">{formatDate(p.scheduled_at)}</td>
                  <td data-label="Título">{p.title}</td>
                  <td data-label="Destinatários">{p.target_user_ids?.length ? `${p.target_user_ids.length} selecionado(s)` : 'Todos'}</td>
                  <td data-label=""><button className="btn btn--ghost btn--small" onClick={() => cancelScheduled(p.id)}>Cancelar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <p className="user-detail__meta">
        O que já foi enviado fica em <Link to="/historico-envios">Histórico</Link>.
      </p>
    </div>
  );
}
