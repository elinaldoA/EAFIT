import { todayDate } from '../data/treinoData';
import { exerciseFitsLimits } from '../data/planPersonalization';
import { needsLowImpact } from '../data/workoutAdjustments';

// Modo viagem: troca o treino de hoje por um circuito sem equipamento. Vale só
// hoje e só neste aparelho (chave travel_workout com a data); o plano salvo não
// muda, e concluir o circuito conta como o treino do dia.
const STORAGE_KEY = 'travel_workout';

const item = (nome, reps, tecnica) => ({ nome, series: '3', reps, descanso: '45s', tecnica, grupo: 'A', aquecimento: 0 });

const impacto = ex => ({ ...ex, impacto: true });
// Limitações que o nome sozinho não denuncia.
const evitar = (ex, ...limitacoes) => ({ ...ex, evita: limitacoes });
const DEAD_BUG = item('Dead Bug (Core Anti-Extensão)', '10 cada', 'Lombar sempre no chão');

// Cada posição do circuito tem o exercício de sempre e as trocas: vale o
// primeiro que cabe nas limitações, na idade e no nível.
const CIRCUIT = [
  [impacto(item('Corrida com Joelhos Altos', '30s', 'Ritmo constante')), evitar(item('Caminhada Abraçando o Joelho', '10 cada', 'A cada passo, abraça um joelho no peito'), 'joelho'), item('Balanço de Pernas Frontal', '12 cada', 'Apoiado, a perna balança pra frente e pra trás')],
  [item('Afundo com Alcance Lateral', '10 cada', 'Controle o movimento'), item('Ponte de Posterior', '12', 'Controle o movimento')],
  [evitar(item('Minhoca (Inchworm)', '8', 'Controle o movimento'), 'ombro', 'lombar'), item('Bird Dog', '10 cada', 'Braço e perna opostos, sem girar o quadril')],
  [item('Agachamento Isométrico na Parede', '30s', 'Costas apoiadas'), item('Caminhada do Soldado', '10 cada', 'Chuta a perna estendida até a mão oposta')],
  [item('Prancha Frontal Estática', '30s', 'Abdômen firme')],
  [item('Tesoura (Scissor Kicks)', '20s', 'Lombar no chão'), DEAD_BUG],
];

// `md`: user_metadata (nivel, idade, peso, altura, limitacoes).
export function travelDay(day, md = {}) {
  const semImpacto = needsLowImpact(md);
  const exercicios = CIRCUIT.flatMap(opcoes => {
    const escolha = opcoes.find(ex => !(semImpacto && ex.impacto) && !ex.evita?.some(l => md.limitacoes?.includes(l)) && exerciseFitsLimits(ex.nome, md.limitacoes, md.idade));
    if (!escolha) return [];
    const { impacto: _impacto, evita: _evita, ...ex } = escolha;
    return [ex];
  });
  return { ...day, foco: 'Viagem: sem equipamento', exercicios, pos: [] };
}

export function isTravelOn(dia, date = todayDate()) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return !!saved && saved.date === date && saved.dia === dia;
  } catch { return false; }
}

export function setTravel(dia, on, date = todayDate()) {
  try {
    if (on) localStorage.setItem(STORAGE_KEY, JSON.stringify({ date, dia }));
    else localStorage.removeItem(STORAGE_KEY);
  } catch { /* sem storage: a escolha só não persiste */ }
}
