import { normalizeName } from './exerciseSwap';

// Exercícios de peso corporal (barra fixa, paralelas, flexão…): o campo de carga
// vira "carga extra". Vazio = só o peso do corpo; "+10" = colete ou anilha;
// "-20" = ajuda da máquina assistida. Como menos ajuda é progresso, a ordem
// numérica (-20 → -15 → 0 → +5) já serve para recordes e sugestões.
const BODYWEIGHT_NAMES = [
  /barra fixa/, /paralelas/, /flex[aã]o/, /mergulho/, /remada invertida/, /pull.?up/, /chin.?up/,
  /\bdips?\b/, /push.?up/, /eleva[cç][aã]o de pernas/, /burpee/, /abdominal/,
];
// Mesmo nome, mas com aparelho: não é peso corporal.
const WITH_MACHINE = /polia|corda|m[aá]quina|halter|barra w|smith/;

export function isBodyweightName(nome) {
  const n = normalizeName(nome);
  if (!n || WITH_MACHINE.test(n)) return false;
  return BODYWEIGHT_NAMES.some(re => re.test(n));
}

// row: linha de exercise_library (equipamento 'peso corporal'), quando já carregada.
export function isBodyweight(nome, row = null) {
  return row?.equipamento === 'peso corporal' || isBodyweightName(nome);
}

// "+10", "-20" e "0" são válidos; o campo aceita o sinal.
export function extraLoadLabel(kg, u) {
  const n = Number(kg);
  if (!Number.isFinite(n) || n === 0) return '';
  return `${n > 0 ? '+' : '−'}${Math.abs(n)} ${u}`;
}
