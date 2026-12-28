// Regras puras da Edge Function send-run-challenge-alerts (testáveis sem rede/banco).

import type { Lang } from './lang.ts';

export type RunChallengeAlert = { kind: string; title: string; rank: number | null };
export type ChallengeSport = 'run' | 'walk' | 'ride';

// Nome do módulo e a atividade em cada idioma, para montar o texto.
const WORDS = {
  run: { module: 'Run', one: 'run', many: 'runs', um: 'Uma corrida', suas: 'suas corridas' },
  walk: { module: 'Walk', one: 'walk', many: 'walks', um: 'Uma caminhada', suas: 'suas caminhadas' },
  ride: { module: 'Bike', one: 'ride', many: 'rides', um: 'Um pedal', suas: 'seus pedais' },
};

const MAX_TITLE = 80;
const MAX_BODY = 200;
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

// Tipos que a função de banco devolve: 'new' (desafio novo) e 'pass' (passaram você).
export function isKnownAlert(kind: string): boolean {
  return kind === 'new' || kind === 'pass';
}

// A tag decide a tela que o toque abre (app-react/src/lib/pushTarget.js): aba
// Desafios do EAFIT Run. Um por desafio e dia, para o aparelho não empilhar.
export function runChallengeTag(kind: string, challenge: string, date: string, sport: ChallengeSport = 'run'): string {
  return `${sport}-challenge-${kind}-${challenge}-${date}`;
}

export function buildRunChallengePush(
  { kind, title, rank }: RunChallengeAlert,
  lang: Lang = 'pt',
  sport: ChallengeSport = 'run',
): { title: string; body: string } {
  const w = WORDS[sport];
  if (kind === 'pass') {
    return lang === 'en'
      ? { title: '👀 Someone passed you', body: clip(`You dropped to #${rank} in "${title}". One ${w.one} and you're back on top!`, MAX_BODY) }
      : { title: '👀 Passaram você no desafio', body: clip(`Você caiu para o ${rank}º lugar em "${title}". ${w.um} e você volta!`, MAX_BODY) };
  }
  return lang === 'en'
    ? { title: clip(`🏆 New challenge on EAFIT ${w.module}`, MAX_TITLE), body: clip(`${title} — tap to join and start counting your ${w.many}.`, MAX_BODY) }
    : { title: clip(`🏆 Novo desafio no EAFIT ${w.module}`, MAX_TITLE), body: clip(`${title} — toque para entrar e começar a somar ${w.suas}.`, MAX_BODY) };
}
