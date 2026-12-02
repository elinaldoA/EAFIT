import { estimateOneRepMax } from './records';
import { t } from './i18n';

// Nível de força: 1RM estimado (Epley) dividido pelo peso corporal.
//
// De onde saem as faixas: base de domínio público do OpenPowerlifting
// (versão de 28/11/2026, https://www.openpowerlifting.org), só competições
// testadas, sem equipamento, com os três levantamentos, de 18 a 39 anos,
// melhor resultado de cada atleta (149.332 homens e 70.135 mulheres).
// São atletas de competição, bem acima de quem só treina, então:
//   Intermediário = percentil 5 dos atletas
//   Avançado      = percentil 50
//   Elite         = percentil 95
//   Básico        = 75% do percentil 5 (escolha do app, não vem da base)
// Valores arredondados para 0,05. A base não tem desenvolvimento nem remada,
// por isso só há três levantamentos.

export const MAX_REPS = 10; // acima disso a estimativa de 1RM piora

export const LEVEL_NAMES = [t('Iniciante'), t('Básico'), t('Intermediário'), t('Avançado'), t('Elite')];

// ratios: múltiplos do peso corporal para [Básico, Intermediário, Avançado, Elite].
export const LIFTS = [
  {
    key: 'agachamento',
    label: t('Agachamento livre'),
    exercises: ['Agachamento Livre', 'Agachamento Livre (pausa no fundo)'],
    ratios: { M: [1.15, 1.55, 2.25, 3.0], F: [0.75, 1.05, 1.7, 2.4] },
  },
  {
    key: 'supino',
    label: t('Supino reto com barra'),
    exercises: ['Supino Reto com Barra', 'Supino Reto com Barra (pausa no peito)'],
    ratios: { M: [0.75, 1.0, 1.45, 1.95], F: [0.45, 0.55, 0.9, 1.4] },
  },
  {
    key: 'terra',
    label: t('Levantamento terra'),
    exercises: ['Levantamento Terra'],
    ratios: { M: [1.35, 1.8, 2.6, 3.4], F: [0.95, 1.3, 2.0, 2.8] },
  },
];

// Peso mais recente: o último registro da aba Corpo ou, sem registro, o do Perfil.
export function currentBodyweight(weightLogs, profileWeight) {
  const valid = v => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return n >= 30 && n <= 300 ? n : null;
  };
  for (let i = (weightLogs?.length || 0) - 1; i >= 0; i--) {
    const n = valid(weightLogs[i].peso);
    if (n) return n;
  }
  return valid(profileWeight);
}

// Melhor 1RM estimado das séries ({ carga, reps }) com até MAX_REPS.
export function bestOneRm(sets) {
  let best = null;
  (sets || []).forEach(s => {
    if (!(parseInt(s.reps, 10) <= MAX_REPS)) return;
    const v = estimateOneRepMax(s.carga, s.reps);
    if (v > 0 && (best === null || v > best)) best = v;
  });
  return best;
}

// { level (0..4), ratio, nextKg: quanto falta de 1RM para a próxima faixa | null,
//   pct: posição na barra de 0 a 100 }. null sem dados suficientes.
export function strengthLevel(lift, sexo, bodyweight, oneRm) {
  const ratios = lift?.ratios[sexo];
  if (!ratios || !(bodyweight > 0) || !(oneRm > 0)) return null;
  const ratio = oneRm / bodyweight;
  const level = ratios.filter(r => ratio >= r - 1e-9).length;
  const next = ratios[level];
  // Meio quilo para cima: "faltam 0 kg" nunca aparece.
  const nextKg = next ? Math.max(0.5, Math.ceil((next * bodyweight - oneRm) * 2 - 1e-9) / 2) : null;
  // Cada uma das 5 faixas ocupa 20% da barra.
  const floor = level ? ratios[level - 1] : 0;
  const inside = next ? (ratio - floor) / (next - floor) : 1;
  const pct = Math.round(Math.min(1, (level + inside) / (ratios.length + 1)) * 100);
  return { level, ratio, nextKg, pct };
}
