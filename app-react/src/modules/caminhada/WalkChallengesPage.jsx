import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { todayDate } from '../../data/treinoData';
import { t, locale } from '../../lib/i18n';
import { RunFriends } from '../corrida/RunChallengesPage';
import { WALK_SAVED_EVENT, fetchWalks, fetchFriendsWeek, formatSteps, readStepGoal } from './walks';
import WalkMedals from './WalkMedals';
import WalkCommunityChallenges from './WalkCommunityChallenges';
import { monthlyWalkChallenges, walkChallengeProgress } from './walkChallenges';

const MEDAL = { 1: '🥇', 2: '🥈', 3: '🥉' };

function MonthChallenges({ walks, today }) {
  const list = monthlyWalkChallenges(walks, today, readStepGoal());
  const month = new Date(`${today}T12:00:00`).toLocaleDateString(locale, { month: 'long' });
  return (
    <div className="section-group">
      <div className="section-group__label">{t('Desafios de {v1}', { v1: month })}</div>
      <ul className="run-challenges">
        {list.map(c => {
          const pct = Math.round(walkChallengeProgress(c) * 100);
          return (
            <li key={c.kind} className={`run-challenge${c.done ? ' run-challenge--done' : ''}`}>
              <span className="run-challenge__icon" aria-hidden="true">{c.done ? '🏅' : c.icon}</span>
              <div className="run-challenge__main">
                <strong>{c.done ? t('Todos os níveis completos!') : c.title}</strong>
                <div className="run-live__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={c.title}>
                  <span style={{ width: `${pct}%` }} />
                </div>
                <span className="run-challenge__meta">
                  {t('{v1} de {v2}', { v1: formatSteps(c.value), v2: formatSteps(c.goal) })}
                  {' · '}{t('nível {v1} de {v2}', { v1: Math.min(c.tierDone + 1, c.tiers), v2: c.tiers })}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function WeekRanking({ rows }) {
  if (!rows || rows.length < 2) return null;
  return (
    <div className="section-group">
      <div className="section-group__label">{t('Passos da semana entre amigos')}</div>
      <ol className="challenge__board run-ranking">
        {rows.map((r, i) => (
          <li key={i} className={r.isMe ? 'challenge__row challenge__row--me' : 'challenge__row'}>
            <span>{MEDAL[r.rank] || `${r.rank}º`} {r.isMe ? t('Você') : r.name}</span>
            <strong>{t('{n} passos', { n: formatSteps(r.steps) })}</strong>
          </li>
        ))}
      </ol>
    </div>
  );
}

// Aba Desafios do EAFIT Walk: desafios do mês, passos da semana entre amigos e amigos
// (os mesmos amigos da conta, lib/friends.js).
export default function WalkChallengesPage() {
  const { user } = useAuth();
  const today = todayDate();
  const [walks, setWalks] = useState([]);
  const [ranking, setRanking] = useState(null);

  const load = useCallback(async () => {
    if (!user) return;
    const [w, r] = await Promise.allSettled([fetchWalks(user.id), fetchFriendsWeek()]);
    if (w.status === 'fulfilled') setWalks(w.value); else console.error('WalkChallenges walks:', w.reason);
    if (r.status === 'fulfilled') setRanking(r.value); else console.error('WalkChallenges week:', r.reason);
  }, [user]);

  useEffect(() => {
    load();
    window.addEventListener(WALK_SAVED_EVENT, load);
    return () => window.removeEventListener(WALK_SAVED_EVENT, load);
  }, [load]);

  return (
    <section id="page-desafios" className="page active">
      <WalkCommunityChallenges />
      <MonthChallenges walks={walks} today={today} />
      <WeekRanking rows={ranking} />
      <WalkMedals walks={walks} stepGoal={readStepGoal()} />
      <RunFriends
        onChange={load}
        emptyText={t('Passe seu código para quem caminha com você (ou digite o dele): vocês veem as caminhadas um do outro e disputam os passos da semana.')}
        shareLabel={t('Compartilhar minhas caminhadas com os amigos')}
      />
    </section>
  );
}
