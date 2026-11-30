import { useEffect, useMemo, useState } from 'react';
import { todayDate, waterStorageKey, getWaterGoalLiters } from '../data/treinoData';
import { useToast } from '../context/useToast';
import { useAuth } from '../context/useAuth';
import { useWorkout } from '../context/useWorkout';
import { fetchWaterLog, upsertWaterLog, fetchWaterLogsRange } from '../lib/waterLog';
import { enqueue } from '../lib/syncQueue';
import { parseLocalDate, toDateStr } from '../lib/utils';
import { buildDailySeries, waterStats } from '../lib/waterStats';
import WaterBars from '../components/WaterBars';
import { WaterCustomAdd, WaterPastDay, WaterSettings } from '../components/WaterTools';
import {
  readWaterPrefs, effectiveWaterGoalMl, waterBonusMl, trainedOn, caffeineMg, addCaffeine, removeCaffeine, readCaffeine,
  CAFFEINE_LIMIT_MG, pastWaterDates, setPastWater,
} from '../lib/waterPlus';
import Skeleton from '../components/Skeleton';

import { t, locale } from '../lib/i18n';
const HISTORY_DAYS = 14;

const QUICK_ADD = [
  { ml: 200, icon: '🥛', label: t('Copo') },
  { ml: 300, icon: '☕', label: t('Caneca') },
  { ml: 500, icon: '🥤', label: t('Garrafa') },
  { ml: 750, icon: '🍶', label: t('Squeeze') },
];

function getWaterMl() {
  return parseInt(localStorage.getItem(waterStorageKey()), 10) || 0;
}

// Até duas casas: com uma, 750ml virava "0,8L" e faltavam "2,1L" de 2,8L (0,8 + 2,1 ≠ 2,8).
function fmtLiters(ml) {
  return (ml / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

export default function HidratacaoPage({ active }) {
  const { user, updateProfile } = useAuth();
  const { markPending } = useWorkout();
  const toast = useToast();
  const waterGoalLiters = useMemo(() => getWaterGoalLiters(user), [user]);
  const prefs = useMemo(() => readWaterPrefs(user?.user_metadata), [user]);
  const trained = trainedOn(todayDate());
  const bonusMl = waterBonusMl(prefs, trained);
  // A meta de hoje inclui o extra do treino; o histórico e as sequências seguem a meta de base.
  const baseGoalMl = waterGoalLiters * 1000;
  const goalMl = effectiveWaterGoalMl(baseGoalMl, prefs, trained);

  const [_tick, setTick] = useState(0);
  const bump = () => setTick(t => t + 1);
  const [waterLogs, setWaterLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  // Últimas adições desta visita, pra "Desfazer" tirar exatamente o que entrou
  // por engano. Vazia (app reaberto), o botão vira um -200ml de correção.
  const [undoStack, setUndoStack] = useState([]);

  const water = getWaterMl();
  const caffeine = readCaffeine(todayDate());

  useEffect(() => {
    if (!active || !user) return;

    async function load() {
      setLoading(true);
      try {
        // Ancora em todayDate() (fuso de Brasília), não em `new Date()` local +
        // toISOString() (UTC) — evita que a janela fique um dia deslocada
        // dependendo do fuso/horário do navegador.
        const since = parseLocalDate(todayDate());
        since.setDate(since.getDate() - (HISTORY_DAYS - 1));

        const [todayMl, history] = await Promise.all([
          fetchWaterLog(user.id, todayDate()),
          fetchWaterLogsRange(user.id, toDateStr(since)),
        ]);
        if (todayMl !== null) localStorage.setItem(waterStorageKey(), todayMl);
        setWaterLogs(history);
        bump();
      } catch (err) {
        console.error('loadHidratacao:', err);
        toast(t('⚠️ Erro ao carregar dados de hidratação'));
      } finally {
        setLoading(false);
      }
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, user]);

  // O dia de hoje vem do localStorage (atualizado na hora a cada toque), não
  // do histórico buscado ao abrir a aba.
  const series = useMemo(() => {
    const s = buildDailySeries(waterLogs, todayDate(), HISTORY_DAYS);
    s[s.length - 1] = { ...s[s.length - 1], ml: water };
    return s;
  }, [waterLogs, water]);
  const stats = useMemo(() => waterStats(series, baseGoalMl), [series, baseGoalMl]);

  function saveWater(next) {
    localStorage.setItem(waterStorageKey(), next);
    bump();
    if (user) {
      upsertWaterLog(user.id, todayDate(), next).catch(err => {
        console.error('upsertWaterLog:', err);
        enqueue('water_log', { userId: user.id, date: todayDate(), amountMl: next });
        markPending();
      });
    }
  }

  function handleAddWater(deltaMl, beverage = 'agua') {
    const next = Math.max(0, water + deltaMl);
    if (deltaMl > 0) {
      const mg = caffeineMg(beverage, deltaMl);
      if (mg) { const total = addCaffeine(todayDate(), mg); if (total > CAFFEINE_LIMIT_MG && total - mg <= CAFFEINE_LIMIT_MG) toast(t('☕ Você passou de {mg} mg de cafeína hoje', { mg: CAFFEINE_LIMIT_MG })); }
      setUndoStack(s => [...s, { ml: deltaMl, mg }].slice(-10));
      if (next >= goalMl && water < goalMl) toast(t('🎉 Meta de hidratação do dia atingida!'));
    }
    saveWater(next);
  }

  function handleUndo() {
    const last = undoStack[undoStack.length - 1] ?? { ml: 200, mg: 0 };
    setUndoStack(s => s.slice(0, -1));
    if (last.mg) removeCaffeine(todayDate(), last.mg);
    saveWater(Math.max(0, water - last.ml));
  }

  function handleResetWater() {
    const before = water;
    const caffeineBefore = caffeine;
    const stack = undoStack;
    setUndoStack([]);
    removeCaffeine(todayDate(), caffeineBefore);
    saveWater(0);
    toast(t('Água de hoje zerada'), 6000, {
      action: { label: t('Desfazer'), onClick: () => { setUndoStack(stack); addCaffeine(todayDate(), caffeineBefore); saveWater(before); } },
    });
  }

  const pct = goalMl ? Math.min(100, (water / goalMl) * 100) : 0;
  const remaining = Math.max(0, goalMl - water);
  // Em copos do botão "Copo" (o primeiro atalho): o número que a pessoa toca até a meta.
  const glassesLeft = Math.ceil(remaining / QUICK_ADD[0].ml);
  const done = water >= goalMl;
  const undoAmount = undoStack[undoStack.length - 1]?.ml;
  const quickAdd = prefs.bottleMl && !QUICK_ADD.some(q => q.ml === prefs.bottleMl)
    ? [...QUICK_ADD, { ml: prefs.bottleMl, icon: '🧴', label: t('Minha garrafa') }]
    : QUICK_ADD;
  const pastDays = pastWaterDates(todayDate()).map(date => ({ date, ml: Number(waterLogs.find(l => l.log_date === date)?.amount_ml) || 0 }));

  async function handleSettings(fields) {
    const { error } = await updateProfile(fields);
    if (error) toast(t('❌ Não foi possível salvar'));
  }
  async function handleSaveBottle(ml) {
    const { error } = await updateProfile({ waterBottleMl: ml });
    toast(error ? t('❌ Não foi possível salvar') : t('🧴 Minha garrafa: {ml} ml', { ml }));
  }
  async function handlePastSave(date, ml) {
    if (!user) return;
    const ok = await setPastWater(user.id, date, ml);
    setWaterLogs(logs => [...logs.filter(l => l.log_date !== date), { log_date: date, amount_ml: ml }]);
    if (!ok) markPending();
    toast(ok ? t('✅ Água do dia atualizada') : t('Sem conexão: vai sincronizar depois'));
  }

  return (
    <section id="page-hidratacao" className="page active">
      <div className={`water-hero${done ? ' water-hero--done' : ''}`}>
        <div className="water-hero__ring" style={{ '--pct': pct }} role="img" aria-label={t('{v1}% da meta de água', { v1: Math.round(pct) })}>
          <div className="water-hero__inner">
            <span className="water-hero__value">{fmtLiters(water)}<small>L</small></span>
            <span className="water-hero__goal">{t('de {liters}L', { liters: fmtLiters(goalMl) })}</span>
          </div>
        </div>
        <div className="water-hero__info">
          <span className="water-hero__kicker">{t('Hidratação hoje')}</span>
          <strong className="water-hero__status">
            {done ? t('Meta batida! 🎉') : t('Faltam {v1}L', { v1: fmtLiters(remaining) })}
          </strong>
          <span className="water-hero__hint">
            {done
              ? t('{v1}% da meta · continue se hidratando', { v1: Math.round(pct) })
              : (glassesLeft === 1 ? t('≈ 1 copo de 200ml') : t('≈ {n} copos de 200ml', { n: glassesLeft }))}
          </span>
          {bonusMl > 0 && <span className="water-hero__hint">{t('🏋️ +{ml} ml na meta de hoje pelo treino', { ml: bonusMl })}</span>}
          {caffeine > 0 && (
            <span className="water-hero__hint">
              {t('☕ Cafeína de hoje: {mg} mg (limite sugerido {limit} mg, só neste aparelho)', { mg: caffeine, limit: CAFFEINE_LIMIT_MG })}
            </span>
          )}
        </div>
      </div>

      <div className="water-quick">
        {quickAdd.map(q => (
          <button key={q.ml} type="button" className="water-quick__btn" onClick={() => handleAddWater(q.ml)}>
            <span className="water-quick__icon" aria-hidden="true">{q.icon}</span>
            <span className="water-quick__ml">+{q.ml}ml</span>
            <span className="water-quick__label">{q.label}</span>
          </button>
        ))}
      </div>

      <WaterCustomAdd bottleMl={prefs.bottleMl} onAdd={handleAddWater} onSaveBottle={handleSaveBottle} />

      <div className="water-actions">
        <button type="button" className="btn btn--ghost btn--sm" disabled={water === 0} onClick={handleUndo}>
          ↶ {undoAmount ? t('Desfazer +{undoAmount}ml', { undoAmount }) : '−200ml'}
        </button>
        <button type="button" className="link-btn water-actions__reset" disabled={water === 0} onClick={handleResetWater}>
          {t('Zerar o dia')}
        </button>
      </div>

      <div className="history-stats water-stats">
        <div className="stat-card">
          <span className="stat-card__value">{stats.avg7 ? fmtLiters(stats.avg7) : '–'}</span>
          <span className="stat-card__label">{t('Média 7 dias (L)')}</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__value">{stats.streak}</span>
          <span className="stat-card__label">{t('Dias seguidos na meta')}</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__value">{stats.daysHit}/{HISTORY_DAYS}</span>
          <span className="stat-card__label">{t('Dias na meta')}</span>
        </div>
      </div>

      <WaterPastDay days={pastDays} onSave={handlePastSave} />

      <div className="section-group">
        <div className="section-group__label">{t('Últimos {HISTORY_DAYS} dias', { HISTORY_DAYS })}</div>
        <div className="dash-card">
          {loading ? <Skeleton height={150} /> : <WaterBars series={series} goalMl={baseGoalMl} />}
          <p className="dash-card__subtitle">
            {t('Meta de {v1}L por dia · melhor dia: {v2} · ajuste a meta em Perfil', { v1: fmtLiters(baseGoalMl), v2: stats.bestMl ? `${fmtLiters(stats.bestMl)}L` : '–' })}
          </p>
        </div>
      </div>

      <WaterSettings prefs={prefs} onSave={handleSettings} />
    </section>
  );
}
