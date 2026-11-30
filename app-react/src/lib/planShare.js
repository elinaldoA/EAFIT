// Compartilhar um plano: vira um texto de ficha, legível por gente e pelo mesmo
// leitor de fichas do "Importar treinos" (lib/workoutPlanImport.js). Quem recebe
// cola o texto em Importar treinos → "Colar texto" e o plano vira dele, com
// séries, repetições, descanso e técnica. Nada de conta, link ou servidor.

const DAY_ORDER = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

const hasSets = ex => parseInt(ex?.series, 10) > 0;

// "Supino Reto 4x8-10 · desc 90s · Carga alta". Descanso só entra se existir.
export function exerciseLine(ex) {
  const parts = [`${ex.nome} ${parseInt(ex.series, 10)}x${String(ex.reps || '').trim() || '10'}`];
  const rest = String(ex.descanso || '').trim();
  if (rest && rest !== '-') parts.push(`desc ${rest}`);
  const tecnica = String(ex.tecnica || '').trim();
  if (tecnica) parts.push(tecnica);
  return parts.join(' · ');
}

// days: dias do plano ({ dia, foco, exercicios, pos }). Devolve o texto ou null
// se o plano não tem nenhum exercício com séries.
export function planToText(days, name = '') {
  const sorted = [...(days || [])].sort((a, b) => DAY_ORDER.indexOf(a.dia) - DAY_ORDER.indexOf(b.dia));
  const blocks = sorted
    .map(d => ({ d, items: [...(d.exercicios || []), ...(d.pos || [])].filter(hasSets) }))
    .filter(b => b.items.length)
    .map(({ d, items }) => [`${d.dia}${d.foco ? ` — ${d.foco}` : ''}`, ...items.map(exerciseLine)].join('\n'));
  if (!blocks.length) return null;
  const title = `📋 ${name || 'Meu plano'} — EAFIT`;
  return `${title}\n\n${blocks.join('\n\n')}\n`;
}

// Abre o compartilhar do aparelho; sem ele, copia para a área de transferência.
// Devolve 'shared' | 'copied' | 'cancelled'.
export async function sharePlanText(text, title) {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}
