import { describe, it, expect, vi } from 'vitest';
import { timeAgo, inboxTarget, inboxText, fetchInbox, fetchProgramMessages } from './inbox';

const q = vi.hoisted(() => {
  const query = { calls: [], results: [] };
  for (const m of ['select', 'is', 'not', 'in', 'order', 'limit']) {
    query[m] = (...args) => { query.calls.push([m, ...args]); return m === 'limit' ? Promise.resolve(query.results.shift() || { data: [], error: null }) : query; };
  }
  return query;
});
vi.mock('./supabase', () => ({ db: { from: () => q } }));

describe('fetchInbox', () => {
  it('o sino busca só os não lidos; a exportação busca todos', async () => {
    q.calls = [];
    await fetchInbox(30);
    expect(q.calls).toContainEqual(['is', 'read_at', null]);
    expect(q.calls).toContainEqual(['not', 'kind', 'in', '(embaixador,influenciador)']);
    q.calls = [];
    await fetchInbox(1000, { unreadOnly: false });
    expect(q.calls.some(c => c[0] === 'is' || c[0] === 'not')).toBe(false);
  });

  it('pede a coluna data e, se ela não existir (ambiente antigo), refaz sem ela', async () => {
    q.calls = [];
    await fetchInbox(30);
    expect(q.calls[0]).toEqual(['select', 'id, kind, title, body, created_at, read_at, data']);

    q.calls = [];
    const rows = [{ id: 1, kind: 'aviso', title: 'a', body: 'b' }];
    q.results = [{ data: null, error: { code: '42703', message: 'column user_notifications.data does not exist' } }, { data: rows, error: null }];
    expect(await fetchInbox(30)).toEqual(rows);
    const selects = q.calls.filter(c => c[0] === 'select').map(c => c[1]);
    expect(selects).toEqual(['id, kind, title, body, created_at, read_at, data', 'id, kind, title, body, created_at, read_at']);
  });

  it('outro erro continua estourando', async () => {
    q.results = [{ data: null, error: { code: '500', message: 'offline' } }];
    await expect(fetchInbox(30)).rejects.toMatchObject({ message: 'offline' });
  });

  it('recados do programa: embaixador e influenciador, lidos e não lidos', async () => {
    q.calls = [];
    await fetchProgramMessages();
    expect(q.calls).toContainEqual(['in', 'kind', ['embaixador', 'influenciador']]);
    expect(q.calls.some(c => c[0] === 'is')).toBe(false);
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-10-10T12:00:00Z').getTime();
  const ago = ms => new Date(now - ms).toISOString();

  it('formata por faixa', () => {
    expect(timeAgo(ago(10_000), now)).toBe('agora');
    expect(timeAgo(ago(5 * 60_000), now)).toBe('há 5 min');
    expect(timeAgo(ago(3 * 3600_000), now)).toBe('há 3 h');
    expect(timeAgo(ago(30 * 3600_000), now)).toBe('ontem');
    expect(timeAgo(ago(3 * 86400_000), now)).toBe('há 3 dias');
  });

  it('não quebra com horário no futuro', () => {
    expect(timeAgo(new Date(now + 60_000).toISOString(), now)).toBe('agora');
  });
});

describe('inboxTarget', () => {
  it('lembretes de treino levam à tela de treino', () => {
    for (const kind of ['workout_today', 'plan_expiring', 'comeback', 'no_plan']) {
      expect(inboxTarget({ kind, title: 'x' })).toMatchObject({ tab: 'treino' });
    }
  });

  it('convite de amigos leva à aba Amigos e resposta de feedback ao Perfil', () => {
    expect(inboxTarget({ kind: 'invite_friends', title: 'x' })).toMatchObject({ tab: 'dash', dashTab: 'amigos' });
    expect(inboxTarget({ kind: 'aviso', title: '💬 Resposta ao seu feedback' })).toMatchObject({ tab: 'perfil', profileCard: 'feedback' });
  });

  it('resposta automática a relato de dor leva ao histórico em Recordes', () => {
    expect(inboxTarget({ kind: 'seguranca', title: 'x' })).toMatchObject({ tab: 'dash', dashTab: 'recordes', label: 'Ver histórico de dores' });
  });

  it('comunicado comum ou tipo desconhecido não leva a lugar nenhum', () => {
    expect(inboxTarget({ kind: 'aviso', title: 'Novidade no app' })).toBeNull();
    expect(inboxTarget({ kind: 'outro', title: 'x' })).toBeNull();
    expect(inboxTarget(null)).toBeNull();
  });
});

describe('inboxText', () => {
  it('aprovado: texto traduzido, com o CREF quando vem em data', () => {
    expect(inboxText({ kind: 'trainer_approved', title: 'x', body: 'y', data: { cref: '012345-G/SP' } })).toEqual({
      title: '✅ Seu acesso de personal foi liberado',
      body: 'Agora você pode usar o modo Personal. CREF confirmado: 012345-G/SP.',
    });
    expect(inboxText({ kind: 'trainer_approved', title: 'x', body: 'y', data: null }).body).toBe('Agora você pode usar o modo Personal.');
  });

  it('recusado: motivo do admin entra como está', () => {
    expect(inboxText({ kind: 'trainer_rejected', title: 'x', body: 'y', data: { reason: 'CREF não encontrado.' } })).toEqual({
      title: 'Seu pedido de personal não foi aprovado',
      body: 'Motivo: CREF não encontrado. Você pode enviar um novo pedido em Perfil → Sou personal trainer.',
    });
  });

  it('recusado sem motivo: só a frase geral', () => {
    const { body } = inboxText({ kind: 'trainer_rejected', data: { reason: '  ' } });
    expect(body).toBe('Não conseguimos confirmar seu pedido. Você pode enviar um novo pedido em Perfil → Sou personal trainer.');
  });

  it('kind antigo, desconhecido ou data nula no recusado usam o texto do banco', () => {
    expect(inboxText({ kind: 'aviso', title: 'T', body: 'B', data: { reason: 'z' } })).toEqual({ title: 'T', body: 'B' });
    expect(inboxText({ kind: 'trainer_rejected', title: 'T', body: 'B', data: null })).toEqual({ title: 'T', body: 'B' });
    expect(inboxText({ kind: 'trainer_rejected', title: 'T', body: 'B' })).toEqual({ title: 'T', body: 'B' });
    expect(inboxText(null)).toEqual({ title: '', body: '' });
  });
});

describe('inboxTarget do pedido de personal', () => {
  it('aprovado abre o Painel do modo Personal; recusado, Perfil → Meu personal', () => {
    expect(inboxTarget({ kind: 'trainer_approved' })).toMatchObject({ mode: 'trainer', tab: 'painel', label: 'Abrir o modo Personal' });
    expect(inboxTarget({ kind: 'trainer_rejected' })).toMatchObject({ mode: 'aluno', tab: 'perfil', profileCard: 'personal', label: 'Abrir meu pedido de personal' });
  });
});
