import { todayDate } from '../data/treinoData';

// Modo viagem: troca o treino de hoje por um circuito sem equipamento. Vale só
// hoje e só neste aparelho (chave travel_workout com a data); o plano salvo não
// muda, e concluir o circuito conta como o treino do dia.
const STORAGE_KEY = 'travel_workout';

const item = (nome, reps, tecnica) => ({ nome, series: '3', reps, descanso: '45s', tecnica, grupo: 'A', aquecimento: 0 });

const CIRCUIT = [
  item('Corrida com Joelhos Altos', '30s', 'Ritmo constante'),
  item('Afundo com Alcance Lateral', '10 cada', 'Controle o movimento'),
  item('Minhoca (Inchworm)', '8', 'Controle o movimento'),
  item('Agachamento Isométrico na Parede', '30s', 'Costas apoiadas'),
  item('Prancha Frontal Estática', '30s', 'Abdômen firme'),
  item('Tesoura (Scissor Kicks)', '20s', 'Lombar no chão'),
];

export function travelDay(day) {
  return { ...day, foco: 'Viagem: sem equipamento', exercicios: CIRCUIT.map(ex => ({ ...ex })), pos: [] };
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
