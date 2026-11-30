import { DAY_NAMES, todayDate } from '../data/treinoData';
import { parseLocalDate, toDateStr } from './utils';

// Plano no calendário do aparelho: um arquivo .ics com um evento semanal
// (RRULE) para cada dia de treino do plano ativo. Hora "flutuante" (sem fuso):
// o evento cai na hora local de quem abre, que é o que o treino pede.
const BYDAY = { Domingo: 'SU', Segunda: 'MO', 'Terça': 'TU', Quarta: 'WE', Quinta: 'TH', Sexta: 'FR', 'Sábado': 'SA' };

const pad = n => String(n).padStart(2, '0');
const compact = dateStr => dateStr.replace(/-/g, '');

// Texto do iCalendar: barra, ponto e vírgula, vírgula e quebra de linha escapados.
export function escapeIcs(text) {
  return String(text ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

// Linhas com mais de 75 caracteres continuam na seguinte, com um espaço na frente.
export function foldLine(line) {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(` ${line.slice(i, i + 74)}`);
  return parts.join('\r\n');
}

// Próxima data (a partir de hoje, inclusive) que cai no dia da semana pedido.
export function nextDateOf(dia, from = todayDate()) {
  const target = DAY_NAMES.indexOf(dia);
  const d = parseLocalDate(from);
  d.setDate(d.getDate() + ((target - d.getDay() + 7) % 7));
  return toDateStr(d);
}

const hasWork = day => [...(day.exercicios || []), ...(day.pos || [])].some(ex => parseInt(ex.series, 10) > 0);

function description(day) {
  return (day.exercicios || []).filter(ex => parseInt(ex.series, 10) > 0)
    .map(ex => `• ${ex.nome} — ${ex.series}x${ex.reps}`)
    .join('\n');
}

// days: dias do plano ativo ({ dia, foco, exercicios, pos }). Devolve o texto
// do .ics, ou null se o plano não tem nenhum dia de treino.
// opts: hour (0-23, padrão 18), minutes (duração, padrão 60), until ("YYYY-MM-DD",
// fim do ciclo do plano), today e stamp (para testes).
export function buildPlanCalendar(days, { hour = 18, minutes = 60, until = null, today = todayDate(), stamp = new Date() } = {}) {
  const workDays = (days || []).filter(d => BYDAY[d.dia] && hasWork(d));
  if (!workDays.length) return null;
  const h = Math.min(23, Math.max(0, Number.isFinite(Number(hour)) ? Number(hour) : 18));
  const end = new Date(2000, 0, 1, h, 0, 0);
  end.setMinutes(end.getMinutes() + Math.max(15, Number(minutes) || 60));
  const stampStr = `${stamp.getUTCFullYear()}${pad(stamp.getUTCMonth() + 1)}${pad(stamp.getUTCDate())}T${pad(stamp.getUTCHours())}${pad(stamp.getUTCMinutes())}${pad(stamp.getUTCSeconds())}Z`;

  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EAFIT//Treino//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:EAFIT — Treino'];
  for (const day of workDays) {
    const date = compact(nextDateOf(day.dia, today));
    const rule = `RRULE:FREQ=WEEKLY;BYDAY=${BYDAY[day.dia]}${until ? `;UNTIL=${compact(until)}T235959` : ''}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:eafit-treino-${BYDAY[day.dia]}-${date}@eafit.com.br`,
      `DTSTAMP:${stampStr}`,
      `DTSTART:${date}T${pad(h)}0000`,
      `DTEND:${date}T${pad(end.getHours())}${pad(end.getMinutes())}00`,
      rule,
      `SUMMARY:${escapeIcs(`🏋️ Treino — ${day.foco || day.dia}`)}`,
      `DESCRIPTION:${escapeIcs(description(day))}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Hora do treino', 'TRIGGER:-PT30M', 'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

// Baixa (ou compartilha, no celular) o arquivo .ics.
export async function downloadCalendar(ics, filename = 'eafit-treino.ics') {
  const file = new File([ics], filename, { type: 'text/calendar' });
  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'EAFIT — Treino' });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
