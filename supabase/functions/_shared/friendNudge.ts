// Texto do push de "cutucada" entre amigos. Puro, para o teste do app importar este mesmo arquivo.
import type { Sport } from './sport.ts';

export type NudgeLang = 'pt' | 'en';

export function nudgeName(meta: unknown, email?: string | null): string {
  const m = (meta || {}) as Record<string, unknown>;
  const apelido = typeof m.apelido === 'string' ? m.apelido.trim() : '';
  const nome = typeof m.nome === 'string' ? m.nome.trim().split(/\s+/)[0] : '';
  return (apelido || nome || (email || '').split('@')[0] || 'Um amigo').slice(0, 30);
}

// O convite fala do esporte de quem recebe (user_metadata.esporte).
const BODY: Record<Sport, Record<NudgeLang, string>> = {
  musculacao: { pt: 'Bora treinar hoje? 💪', en: 'Time to train today? 💪' },
  corrida: { pt: 'Bora correr hoje? 🏃', en: 'Up for a run today? 🏃' },
  caminhada: { pt: 'Bora caminhar hoje? 🚶', en: 'Up for a walk today? 🚶' },
  ciclismo: { pt: 'Bora pedalar hoje? 🚴', en: 'Up for a ride today? 🚴' },
};

export function nudgePush(lang: NudgeLang, name: string, sport: Sport = 'musculacao'): { title: string; body: string } {
  return { title: lang === 'en' ? `👋 ${name} nudged you` : `👋 ${name} te cutucou`, body: BODY[sport][lang] };
}

// Nos módulos de esporte a tag leva o esporte: o toque abre a aba Desafios, onde ficam os amigos (lib/pushTarget.js).
export function nudgeTag(sport: Sport, from: string): string {
  return sport === 'musculacao' ? `friend-nudge-${from}` : `friend-nudge-${sport}-${from}`;
}
