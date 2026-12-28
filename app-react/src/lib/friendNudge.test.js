import { describe, it, expect } from 'vitest';
import { nudgeName, nudgePush, nudgeTag } from '../../../supabase/functions/_shared/friendNudge.ts';
import { friendlyFriendError } from './friends';

describe('texto do push de cutucada', () => {
  it('usa apelido, senão o primeiro nome, senão o começo do e-mail', () => {
    expect(nudgeName({ apelido: ' Zé ', nome: 'José Silva' })).toBe('Zé');
    expect(nudgeName({ nome: 'José Silva' })).toBe('José');
    expect(nudgeName({}, 'maria@x.com')).toBe('maria');
    expect(nudgeName(null, null)).toBe('Um amigo');
    expect(nudgeName({ apelido: 'a'.repeat(50) })).toHaveLength(30);
  });
  it('português e inglês', () => {
    expect(nudgePush('pt', 'Ana')).toEqual({ title: '👋 Ana te cutucou', body: 'Bora treinar hoje? 💪' });
    expect(nudgePush('en', 'Ana').title).toBe('👋 Ana nudged you');
  });
  it('o texto e a tag seguem o esporte de quem recebe', () => {
    expect(nudgePush('pt', 'Ana', 'corrida').body).toBe('Bora correr hoje? 🏃');
    expect(nudgePush('pt', 'Ana', 'caminhada').body).toBe('Bora caminhar hoje? 🚶');
    expect(nudgePush('en', 'Ana', 'ciclismo').body).toBe('Up for a ride today? 🚴');
    expect(nudgeTag('musculacao', 'abc')).toBe('friend-nudge-abc');
    expect(nudgeTag('ciclismo', 'abc')).toBe('friend-nudge-ciclismo-abc');
  });
  it('erros da cutucada viram mensagens claras', () => {
    expect(friendlyFriendError({ message: 'already_nudged' })).toMatch(/já cutucou/);
    expect(friendlyFriendError({ message: 'already_trained' })).toMatch(/já treinou/);
    expect(friendlyFriendError({ message: 'friend_paused' })).toMatch(/pausa/);
    expect(friendlyFriendError({ message: 'too_many_nudges' })).toMatch(/5 cutucadas/);
    expect(friendlyFriendError({ message: 'nudges_off' })).toMatch(/não recebe/);
  });
});
