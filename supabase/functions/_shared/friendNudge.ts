// Texto do push de "cutucada" entre amigos. Puro, para o teste do app importar este mesmo arquivo.
export type NudgeLang = 'pt' | 'en';

export function nudgeName(meta: unknown, email?: string | null): string {
  const m = (meta || {}) as Record<string, unknown>;
  const apelido = typeof m.apelido === 'string' ? m.apelido.trim() : '';
  const nome = typeof m.nome === 'string' ? m.nome.trim().split(/\s+/)[0] : '';
  return (apelido || nome || (email || '').split('@')[0] || 'Um amigo').slice(0, 30);
}

export function nudgePush(lang: NudgeLang, name: string): { title: string; body: string } {
  return lang === 'en'
    ? { title: `👋 ${name} nudged you`, body: 'Time to train today? 💪' }
    : { title: `👋 ${name} te cutucou`, body: 'Bora treinar hoje? 💪' };
}
