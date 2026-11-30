// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn() }));
vi.mock('./supabase', () => ({ db: { rpc: (...a) => h.rpc(...a), functions: { invoke: (...a) => h.invoke(...a) } } }));

import { drawInvitePoster, posterFileName } from './trainerPoster';
import { buildSheetModel, renderSheetPdf, sheetFileName } from './planSheetPdf';
import { createAppointmentSeries } from './trainerAppointments';
import { renewPlans } from './trainerPlan';
import { buildActionQueue, suggestMessage } from './trainerRoster';

beforeEach(() => { h.rpc.mockReset().mockResolvedValue({ error: null }); h.invoke.mockReset().mockResolvedValue({}); });

describe('cartaz de convite', () => {
  function recorder() {
    const calls = { text: [], rect: 0 };
    const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 10 }) }, {
      get: (target, prop) => {
        if (prop in target) return target[prop];
        if (prop === 'fillText') return s => calls.text.push(s);
        if (prop === 'fillRect') return () => { calls.rect += 1; };
        return () => {};
      },
      set: (target, prop, value) => { target[prop] = value; return true; },
    });
    return { ctx, calls };
  }

  it('desenha o título, o nome, o código e o QR', () => {
    const { ctx, calls } = recorder();
    drawInvitePoster(ctx, { code: 'ABC123', name: 'Carlos Lima', link: 'https://eafit.com.br/app/?personal=ABC123' });
    expect(calls.text).toContain('Treine comigo');
    expect(calls.text).toContain('com Carlos Lima');
    expect(calls.text).toContain('ABC123');
    expect(calls.rect).toBeGreaterThan(300); // fundo, faixa, quadro e os módulos escuros do QR
  });

  it('nome comprido é cortado e sem nome não há linha "com"', () => {
    const { ctx, calls } = recorder();
    drawInvitePoster(ctx, { code: 'X1', name: 'N'.repeat(200), link: 'https://x' });
    expect(calls.text.find(s => s.startsWith('com N')).endsWith('…')).toBe(true);
    const second = recorder();
    drawInvitePoster(second.ctx, { code: 'X1', link: 'https://x' });
    expect(second.calls.text.some(s => s.startsWith('com '))).toBe(false);
    expect(posterFileName('ABC123')).toBe('eafit-convite-abc123.png');
  });
});

describe('ficha de treino em PDF', () => {
  const days = [
    { dia: 'Quarta', foco: 'Pernas', exercicios: [{ nome: 'Agachamento Livre', series: '5', reps: '5', descanso: '3min', tecnica: 'Profundo' }], pos: [] },
    { dia: 'Segunda', foco: 'Peito', exercicios: [{ nome: 'Supino Reto', series: '4', reps: '8-10', descanso: '90s', tecnica: '' }], pos: [{ nome: '🏃 Cardio — Esteira', series: '-', reps: '20min', descanso: '-', tecnica: '' }] },
    { dia: 'Domingo', foco: 'Descanso', exercicios: [{ nome: 'Sem treino', series: '-', reps: '-', descanso: '-', tecnica: '' }], pos: [] },
  ];

  it('dias na ordem da semana, sem o descanso, com cardio sem carga', () => {
    const m = buildSheetModel(days, { name: 'ABC', trainerName: 'Carlos' });
    expect(m.days.map(d => d.dia)).toEqual(['Segunda', 'Quarta']);
    expect(m.days[0].items[0]).toMatchObject({ nome: 'Supino Reto', series: '4', reps: '8-10', descanso: '90s', carga: true });
    expect(m.days[0].items[1]).toMatchObject({ series: '', reps: '20min', descanso: '', carga: false });
  });

  it('gera um PDF de verdade, e com muitos exercícios passa de página', async () => {
    const blob = await renderSheetPdf(buildSheetModel(days, { name: 'ABC' }));
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(1500);
    const many = [{ dia: 'Segunda', foco: 'Tudo', exercicios: Array.from({ length: 40 }, (_, i) => ({ nome: `Exercício número ${i + 1}`, series: '3', reps: '10', descanso: '60s', tecnica: 'Uma observação um pouco mais longa para quebrar linha na coluna' })), pos: [] }];
    const big = await renderSheetPdf(buildSheetModel(many, { name: 'Grande' }));
    expect(big.size).toBeGreaterThan(blob.size);
  });

  it('nome do arquivo sem acento nem símbolo', () => {
    expect(sheetFileName('Hipertrofia — ciclo 1', '2026-11-30')).toBe('ficha-hipertrofia-ciclo-1-2026-11-30.pdf');
    expect(sheetFileName('', '2026-11-30')).toBe('ficha-treino-2026-11-30.pdf');
  });
});

describe('createAppointmentSeries', () => {
  const base = { startsIso: new Date(2026, 11, 1, 18).toISOString(), duration: 60, place: 'Academia X', note: '' };

  it('cria uma aula por semana e avisa o aluno uma vez só', async () => {
    const r = await createAppointmentSeries('c1', { ...base, weeks: 4 });
    expect(r).toMatchObject({ created: 4, failed: null });
    expect(h.rpc).toHaveBeenCalledTimes(4);
    expect(h.rpc.mock.calls[0][0]).toBe('trainer_create_appointment');
    expect(h.rpc.mock.calls.map(c => c[1].p_starts)).toHaveLength(4);
    expect(h.invoke).toHaveBeenCalledTimes(1);
    expect(h.invoke.mock.calls[0][1].body.body).toContain('4 aulas');
  });

  it('para na primeira que falha, avisa só das criadas e devolve o erro', async () => {
    h.rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: null }).mockResolvedValue({ error: { message: 'too_many' } });
    const r = await createAppointmentSeries('c1', { ...base, weeks: 5 });
    expect(r.created).toBe(2);
    expect(r.failed.message).toContain('too_many');
    expect(h.rpc).toHaveBeenCalledTimes(3);
    expect(h.invoke.mock.calls[0][1].body.body).toContain('2 aulas');
  });

  it('falha logo na primeira: nada criado e nenhum aviso', async () => {
    h.rpc.mockResolvedValue({ error: { message: 'invalid_time' } });
    const r = await createAppointmentSeries('c1', { ...base, weeks: 3 });
    expect(r.created).toBe(0);
    expect(h.invoke).not.toHaveBeenCalled();
  });
});

describe('renewPlans', () => {
  it('renova um por um e separa quem falhou', async () => {
    const renew = vi.fn(async id => { if (id === 'b') throw new Error('no_duration'); return { name: 'Plano' }; });
    const r = await renewPlans(['a', 'b', 'c'], renew);
    expect(r.ok).toEqual(['a', 'c']);
    expect(r.failed).toEqual([{ id: 'b', error: expect.any(Error) }]);
    expect(renew).toHaveBeenCalledTimes(3);
  });
  it('lista vazia não faz nada', async () => {
    expect(await renewPlans([], vi.fn())).toEqual({ ok: [], failed: [] });
  });
});

describe('fila do painel com mensalidade acabando', () => {
  const roster = [{ id: 'a', name: 'Ana Souza', last_day: '2026-11-29', days7: 3, paused: false, planName: 'ABC', planEnd: '2027-02-01', planByMe: true, tags: [], recent: [] }];
  it('entra como motivo e sugere o recado', () => {
    const queue = buildActionQueue(roster, { today: '2026-11-30', renewals: { a: { due: '2026-12-04', daysLeft: 4, description: 'Mensalidade', amount: 15000 } } });
    expect(queue).toHaveLength(1);
    const reason = queue[0].reasons[0];
    expect(reason).toMatchObject({ kind: 'renovacao', priority: 3 });
    expect(reason.label).toContain('Mensalidade');
    expect(suggestMessage(roster[0], queue[0].reasons, undefined)).toContain('renovar');
  });
  it('sem a informação, o aluno em dia não aparece', () => {
    expect(buildActionQueue(roster, { today: '2026-11-30' })).toHaveLength(0);
  });
});
