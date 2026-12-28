import { describe, it, expect } from 'vitest';
import { runSocialPush } from '../../../supabase/functions/_shared/runSocial.ts';
import { inboxTarget, inboxText } from './inbox';
import { pushTargetKey } from './pushTarget';

describe('avisos de comentário e curtida na corrida', () => {
  it('texto do push em português e inglês', () => {
    expect(runSocialPush('pt', 'kudos', 'Ana', ' ')).toEqual({ title: '👏 Ana aplaudiu sua corrida', body: 'Corrida' });
    expect(runSocialPush('en', 'comment', 'Ana', 'Parque', 'Boa!')).toEqual({ title: '💬 Ana commented on your run', body: 'Parque: Boa!' });
  });

  it('o toque no push e no sino abre o feed de corridas', () => {
    expect(pushTargetKey({ tag: 'run-social-comment-abc' })).toBe('corrida');
    for (const kind of ['run_comment', 'run_kudos']) {
      expect(inboxTarget({ kind })).toMatchObject({ tab: 'inicio', label: 'Ver corrida' });
    }
  });

  it('o sino monta o texto a partir dos dados do aviso', () => {
    expect(inboxText({ kind: 'run_comment', title: 'x', body: 'y', data: { name: 'Ana', run: '', comment: 'Boa!' } }))
      .toEqual({ title: '💬 Ana comentou na sua corrida', body: 'Corrida: Boa!' });
    expect(inboxText({ kind: 'run_kudos', title: 'x', body: 'y', data: { name: 'Ana', run: 'Parque' } }))
      .toEqual({ title: '👏 Ana aplaudiu sua corrida', body: 'Parque' });
    expect(inboxText({ kind: 'run_kudos', title: 'x', body: 'y' })).toEqual({ title: 'x', body: 'y' });
  });
});
