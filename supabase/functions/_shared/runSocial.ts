// Texto do push de comentário e de curtida numa corrida. Puro, para o teste do app importar este mesmo arquivo.
export type RunSocialKind = 'comment' | 'kudos';

export function runSocialPush(
  lang: 'pt' | 'en', kind: RunSocialKind, name: string, runTitle?: string | null, comment?: string | null,
): { title: string; body: string } {
  const en = lang === 'en';
  const run = (runTitle || '').trim() || (en ? 'Run' : 'Corrida');
  if (kind === 'kudos') {
    return { title: en ? `👏 ${name} cheered your run` : `👏 ${name} aplaudiu sua corrida`, body: run };
  }
  return {
    title: en ? `💬 ${name} commented on your run` : `💬 ${name} comentou na sua corrida`,
    body: `${run}: ${comment || ''}`.slice(0, 160),
  };
}
