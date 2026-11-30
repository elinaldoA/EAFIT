import { describe, it, expect } from 'vitest';
import {
  recurringStarts, toCsv, rosterCsv, chargesCsv, revenueByMonth, renewalByClient, nextChargeDraft, appointmentsIcs, escapeIcsText,
} from './trainerTools';

const TODAY = '2026-11-30';

describe('recurringStarts', () => {
  it('uma aula por semana, na mesma hora local', () => {
    const first = new Date(2026, 9, 20, 18, 0).toISOString(); // terça 18:00 local
    const list = recurringStarts(first, 4);
    expect(list).toHaveLength(4);
    list.forEach((iso, i) => {
      const d = new Date(iso);
      expect(d.getHours()).toBe(18);
      expect(d.getDate()).toBe(new Date(2026, 9, 20 + 7 * i).getDate());
    });
  });
  it('limita a 12 semanas e recusa data inválida', () => {
    expect(recurringStarts(new Date(2026, 9, 20, 18).toISOString(), 99)).toHaveLength(12);
    expect(recurringStarts('x', 4)).toEqual([]);
    expect(recurringStarts(new Date().toISOString(), 0)).toHaveLength(1);
  });
});

describe('toCsv', () => {
  const cols = [{ label: 'Nome', get: r => r.n }, { label: 'Valor', get: r => r.v }];
  it('BOM, ponto e vírgula, vírgula decimal e aspas escapadas', () => {
    const csv = toCsv([{ n: 'Ana; "A"', v: 1.5 }], cols);
    expect(csv.startsWith('﻿Nome;Valor\r\n')).toBe(true);
    expect(csv).toContain('"Ana; ""A""";1,5');
  });
  it('texto que viraria fórmula ganha apóstrofo', () => {
    expect(toCsv([{ n: '=SOMA(A1)', v: null }], cols)).toContain("'=SOMA(A1);\r\n");
    expect(toCsv([{ n: '-x', v: 2 }], cols)).toContain("'-x;2");
  });
});

describe('CSVs do personal', () => {
  const roster = [{ id: 'a', name: 'Ana', email: 'ana@x.com', since: '2026-01-02T10:00:00Z', last_day: '2026-11-29', days7: 3, days30: 10, weeklyGoal: 4, planName: 'ABC', planEnd: '2026-12-20', tags: ['Online', 'Anual'], paused: false }];
  it('carteira com situação, aderência e etiquetas', () => {
    const csv = rosterCsv(roster, TODAY);
    expect(csv).toContain('Nome;E-mail;Aluno desde');
    expect(csv).toContain('Ana;ana@x.com;2026-01-02;2026-11-29;Treinou ontem;3;10;75;ABC;2026-12-20;');
    expect(csv).toContain(';Online, Anual;');
  });
  const charges = [
    { clientId: 'a', name: 'Ana', description: 'Mensalidade', amount: 15000, due: '2026-11-10', status: 'paid', paidAt: '2026-11-09T15:00:00Z', method: 'pix', note: '' },
    { clientId: 'a', name: 'Ana', description: 'Mensalidade', amount: 15000, due: '2026-12-10', status: 'open', paidAt: null, method: null, note: 'chave Pix' },
  ];
  it('financeiro, do vencimento mais novo para o mais antigo', () => {
    const lines = chargesCsv(charges, TODAY).split('\r\n');
    expect(lines[1]).toContain('Ana;Mensalidade;150,00;2026-12-10;A vencer;;;chave Pix');
    expect(lines[2]).toContain('Ana;Mensalidade;150,00;2026-11-10;Pago;2026-11-09;Pix');
  });
});

describe('revenueByMonth', () => {
  const charges = [
    { clientId: 'a', amount: 10000, due: '2026-10-05', status: 'paid', paidAt: '2026-10-06T12:00:00' },
    { clientId: 'a', amount: 10000, due: '2026-11-05', status: 'paid', paidAt: '2026-11-04T12:00:00' },
    { clientId: 'b', amount: 8000, due: '2026-11-15', status: 'open' },
    { clientId: 'b', amount: 8000, due: '2026-11-20', status: 'open' },
    { clientId: 'c', amount: 5000, due: '2026-12-10', status: 'open' },
    { clientId: 'c', amount: 5000, due: '2026-12-10', status: 'cancelled' },
  ];
  it('seis meses para trás e dois para frente, com o atual marcado', () => {
    const rows = revenueByMonth(charges, '2026-11-20', { before: 2, ahead: 1 });
    expect(rows.map(r => r.month)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(rows[1].received).toBe(10000);
    expect(rows[2]).toMatchObject({ received: 10000, expected: 8000, overdue: 8000, current: true });
    expect(rows[3].expected).toBe(5000); // cancelada não conta
  });
});

describe('renewalByClient / nextChargeDraft', () => {
  const mk = (clientId, due, over = {}) => ({ clientId, description: 'Mensalidade', amount: 15000, due, status: 'paid', ...over });
  const charges = [
    mk('a', '2026-10-10'), mk('a', '2026-11-10'), mk('a', '2026-12-04', { status: 'open' }), // a última vence em 4 dias
    mk('b', '2026-10-10'), mk('b', '2027-01-10', { status: 'open' }), // longe
    mk('c', '2026-12-01', { status: 'open' }), // avulsa
    mk('d', '2026-10-10'), mk('d', '2026-11-10', { status: 'open' }), // em atraso: já está na fila
  ];
  it('só quem tem série acabando e nada em atraso', () => {
    const r = renewalByClient(charges, TODAY);
    expect(Object.keys(r)).toEqual(['a']);
    expect(r.a).toMatchObject({ due: '2026-12-04', daysLeft: 4, description: 'Mensalidade', amount: 15000 });
  });
  it('rascunho: mesmo valor, um mês depois, mesmo tamanho de série', () => {
    expect(nextChargeDraft(charges.filter(c => c.clientId === 'a'))).toEqual({ description: 'Mensalidade', amount: '150,00', due: '2027-01-04', months: 3 });
    expect(nextChargeDraft([mk('x', '2026-01-31')])).toMatchObject({ due: '2026-02-28', months: 1 });
    expect(nextChargeDraft([])).toBeNull();
  });
});

describe('appointmentsIcs', () => {
  const rows = [
    { id: 1, name: 'Ana, Souza', starts: '2026-12-01T21:00:00Z', duration: 60, place: 'Academia X', note: 'Pernas', status: 'confirmed' },
    { id: 2, name: 'Bia', starts: '2026-12-02T21:00:00Z', duration: 45, place: '', note: '', status: 'cancelled' },
    { id: 3, name: 'Caio', starts: '2026-12-03T21:00:00Z', duration: 30, place: '', note: '', status: 'pending' },
  ];
  it('só as aulas de pé, em UTC, com local e situação', () => {
    const ics = appointmentsIcs(rows, new Date(Date.UTC(2026, 10, 30, 12)));
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART:20261201T210000Z');
    expect(ics).toContain('DTEND:20261201T220000Z');
    expect(ics).toContain('SUMMARY:🏋️ Ana\\, Souza');
    expect(ics).toContain('LOCATION:Academia X');
    expect(ics).toContain('STATUS:TENTATIVE');
    expect(ics).not.toContain('Bia');
    expect(ics.endsWith('\r\n')).toBe(true);
  });
  it('sem aulas devolve null', () => {
    expect(appointmentsIcs([rows[1]])).toBeNull();
    expect(escapeIcsText('a;b')).toBe('a\\;b');
  });
});
