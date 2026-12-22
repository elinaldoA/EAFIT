import { useEffect, useMemo, useState } from 'react';
import { todayDate } from '../data/treinoData';
import { useToast } from '../context/useToast';
import { toDateStr } from '../lib/utils';
import { fetchTrainerCode } from '../lib/trainer';
import { renewPlan, renewPlans, friendlyPlanError } from '../lib/trainerPlan';
import { fetchRoster, buildActionQueue, rosterKpis, initials, suggestMessage } from '../lib/trainerRoster';
import { fetchUnreadReplies } from '../lib/trainerMessages';
import { fetchTrainerAppointments, upcomingAppointments } from '../lib/trainerAppointments';
import { fetchTrainerCharges, chargeSummary, overdueByClient, formatMoney } from '../lib/trainerCharges';
import { trainerInviteLink, shareTrainerInvite, copyTrainerInviteLink, fetchInviteStats } from '../lib/trainerInvite';
import { renewalByClient, chargesCsv, downloadCsv, csvFileName, appointmentsIcs, downloadIcs } from '../lib/trainerTools';
import { renderInvitePoster, posterFileName, shareOrDownloadPng } from '../lib/trainerPoster';
import RevenueCard from './RevenueCard';
import Skeleton from '../components/Skeleton';
import PartnerCampaignsCard from '../components/PartnerCampaignsCard';
import MessageComposer from './MessageComposer';

import { useDeferredRemoval } from '../lib/useDeferredRemoval';
import { t, locale, nTreinos } from '../lib/i18n';
import IconText from '../components/IconText';
import UiIcon from '../components/UiIcon';

// Cor do ícone do motivo: vermelho pede ação já, amarelo pede atenção.
const REASON_TONE = { dor: 'danger', sumido: 'danger', cobranca: 'warning', plano: 'warning', parado: 'warning', cansaco: 'warning' };
const QUEUE_PREVIEW = 6;

function dayLabel(iso, today) {
  const day = toDateStr(new Date(iso));
  if (day === today) return t('Hoje');
  const tomorrow = toDateStr(new Date(new Date(`${today}T12:00:00`).getTime() + 86400000));
  if (day === tomorrow) return t('Amanhã');
  return new Date(iso).toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit' });
}

const hourOf = iso => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });

// Tela inicial do personal: como a carteira está, quem precisa de quê agora,
// a agenda e os atalhos do dia a dia. Tocar num aluno abre a ficha dele.
export default function PainelPage({ userName, onOpenClient, onNavigate, onQueueLoaded }) {
  const toast = useToast();
  const [roster, setRoster] = useState(null);
  const [replies, setReplies] = useState({});
  const [appts, setAppts] = useState([]);
  const [charges, setCharges] = useState([]);
  const [code, setCode] = useState('');
  const [inviteStats, setInviteStats] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [composing, setComposing] = useState(null); // id do aluno com a caixa de recado aberta
  const [reload, setReload] = useState(0);
  const [renewing, setRenewing] = useState(null); // id do aluno, ou 'all' na renovação em lote
  const [posterBusy, setPosterBusy] = useState(false);
  const removal = useDeferredRemoval();
  const today = todayDate();

  useEffect(() => {
    let active = true;
    fetchRoster()
      .then(r => { if (active) setRoster(r); })
      .catch(err => { console.error('fetchRoster:', err); if (active) setRoster([]); });
    fetchUnreadReplies().then(r => { if (active) setReplies(r); }).catch(() => { /* migration pendente */ });
    fetchTrainerAppointments().then(r => { if (active) setAppts(upcomingAppointments(r)); }).catch(() => { /* migration pendente */ });
    fetchTrainerCharges().then(r => { if (active) setCharges(r); }).catch(() => { /* migration pendente */ });
    fetchTrainerCode().then(c => { if (active) setCode(c); }).catch(err => console.error('fetchTrainerCode:', err));
    fetchInviteStats(30).then(s => { if (active) setInviteStats(s); }).catch(() => { /* migration pendente */ });
    return () => { active = false; };
  }, [reload]);

  const overdue = useMemo(() => overdueByClient(charges, today), [charges, today]);
  const billing = useMemo(() => chargeSummary(charges, today), [charges, today]);
  const renewals = useMemo(() => renewalByClient(charges, today), [charges, today]);
  const queue = useMemo(() => (roster ? buildActionQueue(roster, { replies, overdue, renewals, today }) : []), [roster, replies, overdue, renewals, today]);
  const renewable = useMemo(() => queue.filter(q => q.reasons.some(r => r.renew)).map(q => q.client), [queue]);
  const kpis = useMemo(() => rosterKpis(roster || [], today), [roster, today]);
  const todayCount = appts.filter(a => toDateStr(new Date(a.starts)) === today).length;

  useEffect(() => { if (roster) onQueueLoaded?.(queue.filter(q => q.priority <= 2).length); }, [roster, queue, onQueueLoaded]);

  // O botão fica em "Renovando…" por 6s com Desfazer; a renovação (que recomeça o
  // treino e avisa o aluno) só roda depois, ou ao sair da tela. Desfeita, nada é enviado.
  function handleRenew(client) {
    const id = `renew_${client.id}`;
    setRenewing(client.id);
    removal.schedule(id, async () => {
      try {
        await renewPlan(client.id);
        toast(t('✅ Plano renovado'));
        setReload(v => v + 1);
      } catch (err) {
        toast(`❌ ${friendlyPlanError(err)}`);
      } finally {
        setRenewing(null);
      }
    });
    toast(t('Renovando o plano de {name}…', { name: client.name }), 6000, {
      action: { label: t('Desfazer'), onClick: () => { removal.undo(id); setRenewing(null); } },
    });
  }

  // Renova todos de uma vez, com o mesmo desfazer de 6 s: só depois disso cada aluno
  // é renovado (e avisado). Quem não puder (sem prazo no plano) fica de fora e é contado.
  function handleRenewAll() {
    const ids = renewable.map(c => c.id);
    if (!ids.length) return;
    setRenewing('all');
    removal.schedule('renew_all', async () => {
      try {
        const { ok, failed } = await renewPlans(ids);
        toast(failed.length
          ? t('✅ {ok} planos renovados · {n} não deu para renovar (abra a ficha)', { ok: ok.length, n: failed.length })
          : t('✅ {ok} planos renovados', { ok: ok.length }));
        setReload(v => v + 1);
      } finally {
        setRenewing(null);
      }
    });
    toast(t('Renovando {n} planos…', { n: ids.length }), 6000, {
      action: { label: t('Desfazer'), onClick: () => { removal.undo('renew_all'); setRenewing(null); } },
    });
  }

  function handleChargesCsv() {
    downloadCsv(chargesCsv(charges, today), csvFileName('cobrancas', today));
    toast(t('📥 Cobranças baixadas (CSV)'));
  }

  function handleAgendaIcs() {
    const ics = appointmentsIcs(appts);
    if (!ics) { toast(t('Nenhuma aula marcada para exportar.')); return; }
    downloadIcs(ics);
    toast(t('📅 Agenda baixada: abra o arquivo para adicionar ao seu calendário'));
  }

  // Cartaz com o QR do link de convite, para imprimir ou mandar (lib/trainerPoster.js).
  async function handlePoster() {
    setPosterBusy(true);
    try {
      const blob = await renderInvitePoster({ code, name: userName });
      const result = await shareOrDownloadPng(blob, posterFileName(code), t('Treine comigo pelo EAFIT'));
      if (result === 'downloaded') toast(t('🖼️ Cartaz baixado'));
    } catch (err) {
      console.error('cartaz:', err);
      toast(t('❌ Não foi possível gerar o cartaz'));
    } finally {
      setPosterBusy(false);
    }
  }

  async function handleShare() {
    const result = await shareTrainerInvite(code);
    if (result === 'copied') toast(t('📋 Convite copiado'));
    else if (result === 'failed') toast(t('Seu código: {code}', { code }));
  }

  async function handleCopyLink() {
    toast(await copyTrainerInviteLink(code) ? t('🔗 Link copiado') : t('⚠️ Não deu pra copiar o link'));
  }

  const first = String(userName || '').trim().split(/\s+/)[0];
  const dateText = new Date(`${today}T12:00:00`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const visibleQueue = showAll ? queue : queue.slice(0, QUEUE_PREVIEW);

  return (
    <section className="page active trainer-page">
      <div className="painel-hello">
        <small>{dateText}</small>
        <h2>{first ? t('Olá, {name}', { name: first }) : t('Olá!')}</h2>
      </div>

      {!roster && <Skeleton height={86} />}

      {roster && roster.length === 0 && (
        <div className="dash-card trainer-first">
          <div className="dash-card__title"><IconText>{t('🤝 Convide seu primeiro aluno')}</IconText></div>
          <p className="trainer-first__text">{t('Nenhum aluno vinculado ainda. Compartilhe seu código ou link para começar.')}</p>
          <div className="trainer-first__actions">
            <button type="button" className="btn btn--primary" disabled={!code} onClick={handleShare}>{t('Compartilhar convite')}</button>
            <button type="button" className="btn btn--outline" disabled={!code} onClick={handleCopyLink}>{t('Copiar link')}</button>
          </div>
        </div>
      )}

      {roster && roster.length > 0 && (
        <div className="kpi-grid">
          <button type="button" className="kpi" onClick={() => onNavigate('alunos')}>
            <span className="kpi__value">{kpis.total}</span>
            <span className="kpi__label">{t('alunos ativos')}</span>
          </button>
          <div className="kpi">
            <span className="kpi__value">{kpis.active7}<small>/{kpis.total}</small></span>
            <span className="kpi__label">{t('treinaram em 7 dias · {treinos}', { treinos: nTreinos(kpis.sessions7) })}</span>
          </div>
          <div className="kpi">
            <span className={`kpi__value${kpis.adherenceAvg !== null && kpis.adherenceAvg < 50 ? ' kpi__value--warn' : ''}`}>
              {kpis.adherenceAvg === null ? '—' : `${kpis.adherenceAvg}%`}
            </span>
            <span className="kpi__label">{t('aderência média à meta semanal')}</span>
          </div>
          <div className="kpi">
            <span className={`kpi__value${kpis.plansDue ? ' kpi__value--warn' : ''}`}>{kpis.plansDue}</span>
            <span className="kpi__label">{t('planos vencendo ou vencidos')}</span>
          </div>
        </div>
      )}

      {roster && roster.length > 0 && (
        <div className="dash-card">
          <div className="dash-card__title-row">
            <div className="dash-card__title"><IconText>{t('⚡ Precisam de você')}</IconText></div>
            {queue.length > 0 && <span className="painel-count">{queue.length}</span>}
          </div>
          {queue.length === 0 && <p className="dash-empty">{t('Tudo em dia: ninguém parado, sem dor relatada e planos no prazo. 🎉')}</p>}
          {renewable.length >= 2 && (
            <button type="button" className="btn btn--primary btn--sm" style={{ alignSelf: 'flex-start' }} disabled={!!renewing} onClick={handleRenewAll}>
              <IconText>{renewing === 'all' ? t('Renovando…') : t('🔄 Renovar os {n} planos de uma vez', { n: renewable.length })}</IconText>
            </button>
          )}
          {visibleQueue.map(({ client, reasons, priority }) => (
            <div key={client.id} className="action-item">
              <button type="button" className={`action-row action-row--p${Math.min(priority, 3)}`} onClick={() => onOpenClient(reasons.length === 1 && reasons[0].kind === 'cobranca' ? { ...client, openTab: 'cobranca' } : client)}>
                <span className="avatar" aria-hidden="true">{initials(client.name)}</span>
                <span className="action-row__body">
                  <strong>{client.name}</strong>
                  <span className="action-row__reasons">
                    {reasons.map(r => <span key={r.kind + r.label} className="reason-chip"><UiIcon icon={r.icon} tone={REASON_TONE[r.kind]} inline /> {r.label}</span>)}
                  </span>
                </span>
                <span className="action-row__go" aria-hidden="true">›</span>
              </button>
              {reasons.some(r => r.renew) && (
                <button type="button" className="btn btn--outline btn--sm action-item__msg" disabled={!!renewing}
                  aria-label={t('Renovar plano de {name}', { name: client.name })} onClick={() => handleRenew(client)}>
                  <IconText>{renewing === client.id ? t('Renovando…') : t('🔄 Renovar plano')}</IconText>
                </button>
              )}
              <button type="button" className="btn btn--ghost btn--sm action-item__msg" aria-expanded={composing === client.id}
                aria-label={t('Mandar recado para {name}', { name: client.name })}
                onClick={() => setComposing(v => (v === client.id ? null : client.id))}>
                <IconText>{composing === client.id ? t('Fechar') : t('💬 Mandar recado')}</IconText>
              </button>
              {composing === client.id && (
                <div className="action-item__composer">
                  <MessageComposer clientIds={[client.id]} label={t('Enviar recado')}
                    initialText={suggestMessage(client, reasons, overdue[client.id])} onSent={() => setComposing(null)} />
                </div>
              )}
            </div>
          ))}
          {queue.length > QUEUE_PREVIEW && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowAll(v => !v)}>
              {showAll ? t('Mostrar menos') : t('Ver todos ({n})', { n: queue.length })}
            </button>
          )}
        </div>
      )}

      {roster && roster.length > 0 && (
        <div className="dash-card">
          <div className="dash-card__title-row">
            <div className="dash-card__title"><IconText>{t('💰 Cobranças')}</IconText></div>
            {billing.overdueClients > 0 && <span className="painel-count">{t('{n} em atraso', { n: billing.overdueClients })}</span>}
          </div>
          {charges.length === 0 && <p className="dash-empty">{t('Nenhuma cobrança registrada.')}</p>}
          {charges.length > 0 && <div className="recap__grid">
            <div className="recap__stat"><span className={`recap__value${billing.overdue ? ' kpi__value--warn' : ''}`}>{formatMoney(billing.overdue)}</span><span className="recap__label">{t('em atraso')}</span></div>
            <div className="recap__stat"><span className="recap__value">{formatMoney(billing.upcoming)}</span><span className="recap__label">{t('a receber')}</span></div>
            <div className="recap__stat"><span className="recap__value">{formatMoney(billing.receivedMonth)}</span><span className="recap__label">{t('recebido no mês')}</span></div>
          </div>}
          <p className="profile-field__hint m-0">{t('Registre e dê baixa pela ficha do aluno, na aba Cobrança.')}</p>
          {charges.length > 0 && <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={handleChargesCsv}><IconText>{t('📥 Baixar cobranças (CSV)')}</IconText></button>}
        </div>
      )}

      {roster && roster.length > 0 && charges.length > 0 && <RevenueCard charges={charges} today={today} onExport={handleChargesCsv} />}

      <div className="dash-card">
        <div className="dash-card__title-row">
          <div className="dash-card__title"><IconText>{t('📅 Agenda')}</IconText></div>
          {todayCount > 0 && <span className="painel-count">{t('{n} hoje', { n: todayCount })}</span>}
        </div>
        {appts.length === 0 && <p className="dash-empty">{t('Nenhuma aula marcada. Marque pela ficha do aluno, na aba Plano.')}</p>}
        {appts.length > 0 && <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={handleAgendaIcs}><IconText>{t('📅 Exportar agenda (.ics)')}</IconText></button>}
        {appts.slice(0, 6).map(a => (
          <div className="appt" key={a.id}>
            <div className="appt__when">
              <strong>{dayLabel(a.starts, today)}</strong>
              <small>{hourOf(a.starts)}</small>
            </div>
            <div style={{ flex: 1 }}>
              {a.name}
              {a.place && <small>{a.place}</small>}
            </div>
            <span className={`appt__status appt__status--${a.status}`}>{a.status === 'confirmed' ? t('Confirmada') : t('Aguardando')}</span>
          </div>
        ))}
      </div>

      <div className="quick-grid">
        <button type="button" className="quick" onClick={() => onNavigate('modelos')}><span aria-hidden="true"><UiIcon icon="🧩" /></span>{t('Modelos de treino')}</button>
        <button type="button" className="quick" onClick={() => onNavigate('turma')}><span aria-hidden="true"><UiIcon icon="💬" /></span>{t('Recado para a turma')}</button>
        <button type="button" className="quick" onClick={() => onNavigate('turma', 'desafios')}><span aria-hidden="true"><UiIcon icon="🏆" /></span>{t('Novo desafio')}</button>
        <button type="button" className="quick" disabled={!code} onClick={handleShare}><span aria-hidden="true"><UiIcon icon="📤" /></span>{t('Convidar aluno')}</button>
      </div>

      <div className="dash-card trainer-code">
        <div>
          <span className="trainer-code__label">{t('Seu código de convite')}</span>
          <strong className="trainer-code__value">{code || '…'}</strong>
        </div>
        <button type="button" className="btn btn--primary btn--sm" disabled={!code} onClick={handleShare}><IconText>{t('📤 Convidar aluno')}</IconText></button>
      </div>

      {code && (
        <div className="dash-card trainer-link">
          <div className="dash-card__title"><IconText>{t('🔗 Seu link de divulgação')}</IconText></div>
          <code className="trainer-link__url">{trainerInviteLink(code)}</code>
          <div className="trainer-link__actions">
            <button type="button" className="btn btn--outline btn--sm" onClick={handleCopyLink}>{t('Copiar link')}</button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={handleShare}>{t('Compartilhar')}</button>
            <button type="button" className="btn btn--ghost btn--sm" disabled={posterBusy} onClick={handlePoster}><IconText>{posterBusy ? t('Gerando…') : t('🖼️ Cartaz com QR')}</IconText></button>
          </div>
          <p className="profile-field__hint">{t('Poste na bio, nos stories ou mande no WhatsApp. Quem cria a conta pelo link recebe o pedido para autorizar você e já entra na sua lista.')}</p>
          {inviteStats && (
            <div className="recap__grid">
              <div className="recap__stat"><span className="recap__value">{inviteStats.visits}</span><span className="recap__label">{t('visitas pelo link (30 dias)')}</span></div>
              <div className="recap__stat"><span className="recap__value">{inviteStats.signups}</span><span className="recap__label">{t('contas criadas (30 dias)')}</span></div>
              <div className="recap__stat"><span className="recap__value">{inviteStats.clients}</span><span className="recap__label">{t('alunos que entraram pelo link')}</span></div>
            </div>
          )}
        </div>
      )}

      <PartnerCampaignsCard toast={toast} />
    </section>
  );
}
