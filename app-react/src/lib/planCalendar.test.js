import { describe, it, expect } from 'vitest';
import { buildPlanCalendar, escapeIcs, foldLine, nextDateOf } from './planCalendar';

const days = [
  { dia: 'Segunda', foco: 'Peito / Tríceps', exercicios: [{ nome: 'Supino, Reto', series: '4', reps: '8-10' }], pos: [] },
  { dia: 'Terça', foco: 'Descanso', exercicios: [{ nome: 'Sem treino', series: '-', reps: '-' }], pos: [] },
  { dia: 'Quarta', foco: 'Pernas', exercicios: [{ nome: 'Agachamento', series: '5', reps: '5' }], pos: [] },
];
const opts = { hour: 7, today: '2026-11-30', stamp: new Date(Date.UTC(2026, 10, 30, 12, 0, 0)) };

describe('planCalendar', () => {
  it('um evento semanal por dia de treino, pulando os dias sem séries', () => {
    const ics = buildPlanCalendar(days, opts);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=WE');
    expect(ics).not.toContain('BYDAY=TU');
    expect(ics.endsWith('\r\n')).toBe(true);
  });

  it('começa na próxima data do dia da semana, na hora escolhida', () => {
    const ics = buildPlanCalendar(days, opts);
    expect(ics).toContain('DTSTART:20261130T070000'); // 30/11/2026 é segunda
    expect(ics).toContain('DTEND:20261130T080000');
    expect(ics).toContain('DTSTART:20261202T070000');
  });

  it('limita ao fim do ciclo e escapa o texto', () => {
    const ics = buildPlanCalendar(days, { ...opts, until: '2026-12-28' });
    expect(ics).toContain('UNTIL=20261228T235959');
    expect(ics).toContain('Supino\\, Reto');
  });

  it('sem dia de treino devolve null', () => {
    expect(buildPlanCalendar([days[1]], opts)).toBeNull();
    expect(buildPlanCalendar([], opts)).toBeNull();
  });

  it('nextDateOf inclui hoje e escapeIcs/foldLine seguem o formato', () => {
    expect(nextDateOf('Segunda', '2026-11-30')).toBe('2026-11-30');
    expect(nextDateOf('Domingo', '2026-11-30')).toBe('2026-12-06');
    expect(escapeIcs('a;b,c\nd\\e')).toBe('a\\;b\\,c\\nd\\\\e');
    const folded = foldLine('X'.repeat(160)).split('\r\n');
    expect(folded[0]).toHaveLength(75);
    expect(folded.slice(1).every(l => l.startsWith(' ') && l.length <= 75)).toBe(true);
  });
});
