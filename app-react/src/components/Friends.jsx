import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '../context/useToast';
import { useAuth } from '../context/useAuth';
import { formatScore } from '../lib/challenges';
import { timeAgo } from '../lib/inbox';
import {
  REACTIONS, KIND_ICON, RANK_PERIODS, RANK_METRICS, fetchFriendLeaderboard, rankScores, readShareKinds, syncShareKinds, friendlyFriendError, normalizeFriendCode, shareFriendCode, weeklyRanking,
  fetchMyFriendProfile, setShareActivity, nudgeFriend, requestFriend, respondFriend, removeFriendship,
  fetchMyFriends, fetchFeed, reactToEvent, REPORT_REASONS, reportFeedEvent,
} from '../lib/friends';
import { useDeferredRemoval } from '../lib/useDeferredRemoval';
import Loading from './Loading';

import { t } from '../lib/i18n';
const REASON_LABELS = () => ({ ofensivo: t('Ofensivo'), spam: t('Spam'), falso: t('Informação falsa'), outro: t('Outro motivo') });

function FeedItem({ ev, onReact, onReport }) {
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(false);
  const labels = REASON_LABELS();

  async function report(reason) {
    if (await onReport(ev.id, reason)) setReported(true);
    setReporting(false);
  }

  return (
    <li className="feed__item">
      <span className="feed__icon" aria-hidden="true">{KIND_ICON[ev.kind]}</span>
      <div className="feed__main">
        <div className="feed__text">
          <strong>{ev.isMe ? t('Você') : ev.name}</strong> · {ev.title}
        </div>
        <div className="feed__meta">{ev.detail ? `${ev.detail} · ` : ''}{timeAgo(ev.at)}</div>
        <div className="feed__reactions">
          {REACTIONS.map(emoji => {
            const n = ev.counts[emoji] || 0;
            return (
              <button
                key={emoji} type="button" aria-pressed={ev.mine === emoji}
                aria-label={t('Reagir com {emoji}', { emoji })}
                className={`feed__react${ev.mine === emoji ? ' feed__react--on' : ''}`}
                onClick={() => onReact(ev.id, emoji)}
              >{emoji}{n > 0 && <span>{n}</span>}</button>
            );
          })}
          {!ev.isMe && !reported && (
            <button
              type="button" className="feed__react feed__report" aria-expanded={reporting}
              aria-label={t('Denunciar publicação')} onClick={() => setReporting(r => !r)}
            >⋯</button>
          )}
          {reported && <span className="feed__meta">{t('Denúncia enviada')}</span>}
        </div>
        {reporting && (
          <div className="feed__report-menu" role="group" aria-label={t('Motivo da denúncia')}>
            {REPORT_REASONS.map(r => (
              <button key={r} type="button" className="btn btn--outline btn--sm" onClick={() => report(r)}>{labels[r]}</button>
            ))}
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setReporting(false)}>{t('Cancelar')}</button>
          </div>
        )}
      </div>
    </li>
  );
}

const PERIOD_LABEL = { semana: () => t('Semana (7 dias)'), mes: () => t('Mês') };
const METRIC_LABEL = { dias: () => t('Dias treinados'), volume: () => t('Volume (kg)'), sequencia: () => t('Maior sequência') };

// Ranking entre amigos. Semana + dias é o de sempre (vem da lista de amigos); as outras
// combinações vêm da função nova do servidor e, sem ela, mostram um aviso.
function FriendRanking({ ranking }) {
  const [period, setPeriod] = useState('semana');
  const [metric, setMetric] = useState('dias');
  const [state, setState] = useState({ key: '', rows: null, failed: false });
  const key = `${period}|${metric}`;
  const classic = key === 'semana|dias';

  useEffect(() => {
    if (classic) return undefined;
    let active = true;
    fetchFriendLeaderboard(period, metric)
      .then(rows => { if (active) setState({ key, rows: rankScores(rows), failed: false }); })
      .catch(err => { console.error('fetchFriendLeaderboard:', err); if (active) setState({ key, rows: null, failed: true }); });
    return () => { active = false; };
  }, [classic, key, period, metric]);

  const rows = classic ? ranking.map(r => ({ name: r.name, score: r.week, isMe: r.isMe, rank: r.rank })) : (state.key === key ? state.rows : null);
  const failed = !classic && state.key === key && state.failed;

  return (
    <>
      <div className="friends__label">{t('Ranking entre amigos')}</div>
      <div className="water-tools__row">
        <select className="input input--sm" value={period} onChange={e => setPeriod(e.target.value)} aria-label={t('Período do ranking')}>
          {RANK_PERIODS.map(p => <option key={p} value={p}>{PERIOD_LABEL[p]()}</option>)}
        </select>
        <select className="input input--sm" value={metric} onChange={e => setMetric(e.target.value)} aria-label={t('O que o ranking mede')}>
          {RANK_METRICS.map(m => <option key={m} value={m}>{METRIC_LABEL[m]()}</option>)}
        </select>
      </div>
      {failed && <p className="dash-empty">{t('Esse ranking não está disponível agora.')}</p>}
      {!failed && !rows && <Loading label={t('Carregando ranking…')} />}
      {rows && (
        <ol className="challenge__board">
          {rows.map((r, i) => (
            <li key={i} className={r.isMe ? 'challenge__row challenge__row--me' : 'challenge__row'}>
              <span>{t('{rank}º {name}', { rank: r.rank, name: r.name })}</span><strong>{formatScore(metric, r.score)}</strong>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

// Dashboard → Amigos: código pessoal, pedidos, ranking semanal e feed com reações.
export default function Friends({ myWeek }) {
  const toast = useToast();
  const auth = useAuth();
  const shareKinds = readShareKinds(auth?.user?.user_metadata);
  const [profile, setProfile] = useState(null);
  const [friends, setFriends] = useState(null);
  const [feed, setFeed] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const removal = useDeferredRemoval();

  const reload = useCallback(async () => {
    try {
      const [p, f, e] = await Promise.all([fetchMyFriendProfile(), fetchMyFriends(), fetchFeed()]);
      setProfile(p); setFriends(f); setFeed(e);
    } catch (err) {
      console.error('Friends reload:', err);
      setFriends(f => f || []); setFeed(e => e || []);
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const shown = useMemo(() => (friends || []).filter(f => !removal.hidden.has(f.id)), [friends, removal.hidden]);
  const incoming = shown.filter(f => f.status === 'incoming');
  const outgoing = shown.filter(f => f.status === 'outgoing');
  const accepted = shown.filter(f => f.status === 'friend');
  const ranking = useMemo(() => weeklyRanking(shown, myWeek), [shown, myWeek]);

  async function act(fn, okMsg) {
    try { await fn(); if (okMsg) toast(okMsg); await reload(); }
    catch (err) { toast(`❌ ${friendlyFriendError(err)}`); }
  }

  // Tira da tela na hora; a exclusão no servidor (sem volta) roda em 6s, a não ser que desfaça.
  function handleRemoveFriend(f) {
    removal.schedule(f.id, async () => {
      try { await removeFriendship(f.id); } catch (err) { toast(`❌ ${friendlyFriendError(err)}`); }
      await reload();
    });
    toast(t('{name} removido dos amigos', { name: f.name }), 6000, {
      action: { label: t('Desfazer'), onClick: () => removal.undo(f.id) },
    });
  }

  async function handleAdd() {
    const c = normalizeFriendCode(code);
    if (c.length < 4) { setError(t('Digite o código do seu amigo.')); return; }
    setBusy(true); setError('');
    try {
      const res = await requestFriend(c);
      setCode('');
      toast(res === 'accepted' ? t('🎉 Vocês agora são amigos!') : res === 'already' ? t('Pedido já enviado ou já são amigos') : t('📨 Pedido enviado!'));
      await reload();
    } catch (err) {
      setError(friendlyFriendError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleShareCode() {
    const result = await shareFriendCode(profile.code);
    if (result === 'copied') toast(t('📋 Convite copiado'));
    else if (result === 'failed') toast(t('Código: {code}', { code: profile.code }));
  }

  async function handleReport(id, reason) {
    try {
      await reportFeedEvent(id, reason);
      toast(t('🚩 Denúncia enviada. A equipe vai analisar.'));
      return true;
    } catch (err) {
      toast(`❌ ${friendlyFriendError(err)}`);
      return false;
    }
  }

  async function handleReact(id, emoji) {
    try { await reactToEvent(id, emoji); setFeed(await fetchFeed()); }
    catch (err) { toast(`❌ ${friendlyFriendError(err)}`); }
  }

  async function handleShareKind(kind, on) {
    const next = { ...shareKinds, [kind]: on };
    syncShareKinds({ friendShare: next });
    const { error: err } = await auth.updateProfile({ friendShare: next });
    if (err) { syncShareKinds({ friendShare: shareKinds }); toast(t('❌ Não foi possível salvar')); return; }
    toast(on ? t('👀 Isso volta a aparecer para seus amigos') : t('🙈 Isso deixou de aparecer para seus amigos'));
  }

  async function handleNudge(f) {
    try { await nudgeFriend(f.id); toast(t('👋 {name} foi cutucado!', { name: f.name })); }
    catch (err) { toast(`❌ ${friendlyFriendError(err)}`); }
  }

  async function handleToggleNudges(on) {
    const { error: err } = await auth.updateProfile({ friendNudges: on });
    toast(err ? t('❌ Não foi possível salvar') : on ? t('👋 Seus amigos podem te cutucar') : t('🔕 Ninguém mais te cutuca'));
  }

  function handleToggleShare() {
    const next = !profile.share;
    act(() => setShareActivity(next), next ? t('👀 Seus amigos voltam a ver sua atividade') : t('🙈 Sua atividade ficou oculta'));
  }

  if (!friends || !feed) return <div className="dash-card"><Loading label={t('Carregando amigos…')} /></div>;

  return (<>
    <div className="dash-card">
      <div className="dash-card__title">{t('👥 Amigos')}</div>
      {profile && (
        <div className="friends__me">
          <span>{t('Seu código:')} <strong className="friends__code">{profile.code}</strong></span>
          <button type="button" className="btn btn--outline btn--sm" onClick={handleShareCode}>{t('📤 Convidar')}</button>
        </div>
      )}
      <div className="challenge__form">
        <input
          className="input input--sm" placeholder={t('Código do seu amigo')} maxLength={12} autoCapitalize="characters"
          value={code} onChange={e => setCode(e.target.value)} aria-label={t('Código do seu amigo')}
        />
        <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleAdd}>
          {busy ? t('Enviando…') : t('Adicionar amigo')}
        </button>
      </div>
      {error && <p className="profile-field__hint text-error" role="alert">{error}</p>}

      {incoming.length > 0 && (
        <div className="friends__block">
          <div className="friends__label">{t('Pedidos recebidos')}</div>
          {incoming.map(f => (
            <div className="friends__row" key={f.id}>
              <span>{f.name}</span>
              <span className="friends__actions">
                <button type="button" className="btn btn--primary btn--sm" onClick={() => act(() => respondFriend(f.id, true), t('🎉 Amigo adicionado!'))}>{t('Aceitar')}</button>
                <button type="button" className="btn btn--outline btn--sm" onClick={() => act(() => respondFriend(f.id, false))}>{t('Recusar')}</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {outgoing.length > 0 && (
        <div className="friends__block">
          <div className="friends__label">{t('Aguardando resposta')}</div>
          {outgoing.map(f => (
            <div className="friends__row" key={f.id}>
              <span>{f.name}</span>
              <button type="button" className="btn btn--outline btn--sm" onClick={() => act(() => removeFriendship(f.id))}>{t('Cancelar')}</button>
            </div>
          ))}
        </div>
      )}

      {accepted.length === 0 && incoming.length === 0 && outgoing.length === 0 && (
        <p className="dash-empty">{t('Passe seu código para um amigo (ou digite o dele) e acompanhem os treinos um do outro.')}</p>
      )}

      {accepted.length > 0 && (
        <div className="friends__block">
          <FriendRanking ranking={ranking} />
          <details className="friends__manage">
            <summary>{t('Gerenciar amigos')}</summary>
            {accepted.map(f => (
              <div className="friends__row" key={f.id}>
                <span>{f.name}{f.week === null ? t('· atividade oculta') : ''}</span>
                <span className="friends__actions">
                  <button type="button" className="btn btn--outline btn--sm" onClick={() => handleNudge(f)}>{t('👋 Cutucar')}</button>
                  <button
                    type="button" className="btn btn--outline btn--sm"
                    onClick={() => handleRemoveFriend(f)}
                  >{t('Remover')}</button>
                </span>
              </div>
            ))}
          </details>
        </div>
      )}
    </div>

    <div className="dash-card">
      <div className="dash-card__title">{t('📣 Atividade dos amigos')}</div>
      {feed.length === 0 ? (
        <p className="dash-empty">{t('Quando você ou seus amigos concluírem treinos e baterem recordes, aparece aqui.')}</p>
      ) : (
        <ul className="feed">{feed.map(ev => <FeedItem key={ev.id} ev={ev} onReact={handleReact} onReport={handleReport} />)}</ul>
      )}
      {profile && (
        <label className="friends__privacy">
          <input type="checkbox" checked={profile.share} onChange={handleToggleShare} />
          {t('Compartilhar minha atividade com os amigos')}
        </label>
      )}
      {profile?.share && auth?.updateProfile && (
        <div className="friends__privacy friends__kinds">
          {[['workouts', t('Treinos concluídos e sequência')], ['records', t('Recordes')]].map(([k, label]) => (
            <label key={k}>
              <input type="checkbox" checked={shareKinds[k]} onChange={e => handleShareKind(k, e.target.checked)} />
              {label}
            </label>
          ))}
        </div>
      )}
      {auth?.updateProfile && (
        <label className="friends__privacy">
          <input type="checkbox" checked={auth.user?.user_metadata?.friendNudges !== false} onChange={e => handleToggleNudges(e.target.checked)} />
          {t('Receber cutucadas dos amigos')}
        </label>
      )}
    </div>
  </>);
}
