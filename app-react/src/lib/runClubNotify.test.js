import { describe, it, expect } from 'vitest';
import { runClubPush } from '../../../supabase/functions/_shared/runClubPush.ts';
import { inboxTarget, inboxText } from './inbox';
import { pushTargetKey } from './pushTarget';

const KINDS = ['join', 'owner', 'closed', 'goal'];

describe('avisos dos clubes de corrida', () => {
  it('o toque no push e no sino abre a aba Desafios', () => {
    for (const kind of KINDS) {
      expect(pushTargetKey({ tag: `run-club-${kind}-abc` })).toBe('desafios');
      expect(inboxTarget({ kind: `club_${kind}` })).toMatchObject({ tab: 'desafios', label: 'Ver clubes' });
    }
  });

  it('o sino e o push dizem o mesmo texto', () => {
    for (const kind of KINDS) {
      expect(inboxText({ kind: `club_${kind}`, title: 'x', body: 'y', data: { name: 'Ana', club: 'Asa', goal: 100 } }))
        .toEqual(runClubPush('pt', kind, 'Ana', 'Asa', 100));
    }
  });

  it('push em inglês', () => {
    expect(runClubPush('en', 'goal', 'Ana', 'Asa', 100).body).toBe('100 km together. Well done!');
  });
});
