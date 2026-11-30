import { fetchEntriesRange } from './nutritionEntries';
import { toCsv, downloadCsv } from './csv';
import { t } from './i18n';
import { MICRO_KEYS, MICRO_INFO } from './micronutrients';

// Diário alimentar em CSV: uma linha por alimento registrado (data, refeição,
// nome, calorias e macros, e fibra, sódio, açúcar e gordura saturada quando o
// alimento trazia o dado). Os totais do dia estão no "Resumo (CSV)".
const MEAL_LABEL = {
  cafe: () => t('Café da manhã'), almoco: () => t('Almoço'), lanche: () => t('Lanche'),
  jantar: () => t('Jantar'), ceia: () => t('Ceia'), outro: () => t('Outros'),
};

const orNull = v => (v == null ? null : Number(v));

export function diaryCsv(rows) {
  return toCsv(rows, [
    { label: t('Data'), get: r => String(r.log_date).slice(0, 10) },
    { label: t('Refeição'), get: r => (MEAL_LABEL[r.meal] || MEAL_LABEL.outro)() },
    { label: t('Alimento'), get: r => r.name },
    { label: t('Calorias (kcal)'), get: r => r.kcal ?? 0 },
    { label: t('Proteína (g)'), get: r => Number(r.protein_g) || 0 },
    { label: t('Carboidratos (g)'), get: r => Number(r.carbs_g) || 0 },
    { label: t('Gorduras (g)'), get: r => Number(r.fat_g) || 0 },
    { label: t('Fibras (g)'), get: r => orNull(r.fiber_g) },
    { label: t('Sódio (mg)'), get: r => orNull(r.sodium_mg) },
    { label: t('Açúcares (g)'), get: r => orNull(r.sugar_g) },
    { label: t('Gordura saturada (g)'), get: r => orNull(r.sat_fat_g) },
    ...MICRO_KEYS.map(k => ({ label: `${MICRO_INFO[k].label()} (${MICRO_INFO[k].unit})`, get: r => orNull(r.micros?.[k]) })),
  ]);
}

// Do primeiro registro até hoje. Devolve quantos alimentos foram exportados.
export async function exportDiaryCSV(userId, today) {
  const rows = await fetchEntriesRange(userId, '2000-01-01');
  downloadCsv(diaryCsv(rows), `eafit-diario-alimentar-${today}.csv`);
  return rows.length;
}
