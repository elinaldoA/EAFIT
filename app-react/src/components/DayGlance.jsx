import { todayDate, waterStorageKey, getWaterGoalLiters } from '../data/treinoData';
import { readLocalTotals } from '../lib/proteinLog';
import { nutritionProfile, effectiveNutritionGoals, readGoalOverride } from '../lib/nutritionGoals';
import { readWaterPrefs, effectiveWaterGoalMl, trainedOn } from '../lib/waterPlus';
import { t, locale } from '../lib/i18n';

const pct = (value, goal) => (goal > 0 ? Math.min(100, Math.round((value / goal) * 100)) : 0);

function Tile({ icon, label, value, goalText, percent, done }) {
  return (
    <div className={`glance-tile${done ? ' glance-tile--done' : ''}`}>
      <span className="glance-tile__icon" aria-hidden="true">{icon}</span>
      <span className="glance-tile__label">{label}</span>
      <strong className="glance-tile__value">{value}</strong>
      {goalText && <small className="glance-tile__goal">{goalText}</small>}
      {percent != null && (
        <div className="glance-tile__track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <div className="glance-tile__fill" style={{ width: `${percent}%` }} />
        </div>
      )}
    </div>
  );
}

const fmtL = ml => (ml / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 });

// Início → "Hoje": água, proteína e treino num relance (valores deste aparelho, os mesmos das abas
// Hidratação e Nutrição). Sem metas de nutrição (perfil incompleto), a proteína não aparece.
export default function DayGlance({ user, workouts, weeklyGoal, weekDone }) {
  const today = todayDate();
  const md = user?.user_metadata || {};
  const waterMl = parseInt(localStorage.getItem(waterStorageKey()), 10) || 0;
  const waterGoal = effectiveWaterGoalMl(getWaterGoalLiters(user) * 1000, readWaterPrefs(md), trainedOn(today));
  const goals = effectiveNutritionGoals(nutritionProfile(md), readGoalOverride(md));
  const totals = readLocalTotals();
  const trainedToday = (workouts || []).some(w => w.completed && w.workout_date === today);

  return (
    <div className="dash-card day-glance">
      <div className="dash-card__title">{t('Hoje')}</div>
      <div className="day-glance__tiles">
        <Tile
          icon="💧" label={t('Água')} value={`${fmtL(waterMl)} L`} goalText={t('de {liters} L', { liters: fmtL(waterGoal) })}
          percent={pct(waterMl, waterGoal)} done={waterMl >= waterGoal}
        />
        {goals && (
          <Tile
            icon="🍗" label={t('Proteína')} value={`${totals.protein} g`} goalText={t('de {g} g', { g: goals.protein })}
            percent={pct(totals.protein, goals.protein)} done={totals.protein >= goals.protein}
          />
        )}
        <Tile
          icon="🏋️" label={t('Treino')} value={trainedToday ? t('Feito ✓') : t('Ainda não')}
          goalText={weeklyGoal ? t('{n} de {goal} na semana', { n: weekDone, goal: weeklyGoal }) : null}
          percent={weeklyGoal ? pct(weekDone, weeklyGoal) : null} done={trainedToday}
        />
      </div>
    </div>
  );
}
