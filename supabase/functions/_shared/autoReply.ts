// Resposta automática de comentários (Marketing → Comentários): só o simples sai
// sozinho, com texto pronto escolhido por palavra-chave. Na dúvida, o
// comentário fica para uma pessoa responder.

export type ReplyRule = { id: string; keywords: string[]; replies: string[]; emoji_only: boolean; praise: boolean; active: boolean };
export type Incoming = { id: string; text: string; author: string | null; platform: string };
export type Decision =
  | { action: 'reply'; ruleId: string; text: string }
  | { action: 'review'; reason: string };

export const MAX_AUTO_LENGTH = 140;

// Radicais sem acento: saúde, dinheiro, reclamação e problema nunca saem sozinhos.
const SENSITIVE = [
  'dor', 'doi', 'doendo', 'lesao', 'lesion', 'machuc', 'hernia', 'cirurg', 'medico', 'medica', 'remedio', 'gravid', 'gestante',
  'diabet', 'pressao', 'cardiac', 'coracao', 'anorex', 'bulim', 'depress', 'suicid', 'anaboliz', 'hormonio',
  'cancel', 'reembols', 'estorn', 'dinheiro', 'cobr', 'golpe', 'fraude', 'engan', 'propaganda', 'processo', 'procon',
  'erro', 'bug', 'trava', 'problema', 'lixo', 'ruim', 'pessim', 'horrivel', 'odiei', 'merda', 'bosta',
];
// Curtos demais para casar por começo de palavra ("dor" não pode pegar "dormir").
const WHOLE_WORD = new Set(['dor', 'doi', 'erro', 'bug', 'ruim', 'lixo']);
const NEGATION = ['nao', 'nunca', 'nem', 'mas', 'porem'];
const BAD_EMOJI = /[😡😠🤬👎🤮🤢💩🤡😒🙄😢😭]/u;

export function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}@?\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

const hasPhrase = (words: string, phrase: string) => {
  const p = normalize(phrase).replace(/\?/g, '').trim();
  return !!p && ` ${words} `.includes(` ${p} `);
};

// "Ana Souza" → "Ana". No Instagram só vem o @usuário, que fica estranho no
// meio da frase: o {nome} sai.
export function fillName(template: string, author: string | null, platform: string): string {
  const name = platform === 'instagram' ? '' : String(author || '').trim().split(/\s+/)[0] || '';
  const out = template.replace(/,?\s*\{nome\}/g, (m) => (name ? m.replace('{nome}', name) : '')).replace(/^\s*[!,]\s*/, '').trim();
  return out.charAt(0).toUpperCase() + out.slice(1);
}

// Mesmo comentário sempre cai na mesma variação.
function pick<T>(list: T[], seed: string): T {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return list[h % list.length];
}

export function decide(c: Incoming, rules: ReplyRule[]): Decision {
  const review = (reason: string): Decision => ({ action: 'review', reason });
  const raw = (c.text || '').trim();
  if (!raw) return review('comentário sem texto');
  if (raw.length > MAX_AUTO_LENGTH) return review('comentário longo');
  if (/https?:|www\./i.test(raw)) return review('tem link');
  if (BAD_EMOJI.test(raw)) return review('tom negativo');

  const clean = normalize(raw);
  if (clean.includes('@')) return review('marcou alguém');
  const question = clean.includes('?');
  const words = clean.replace(/\?/g, ' ').replace(/\s+/g, ' ').trim();
  const tokens = words.split(' ');
  if (SENSITIVE.some((s) => tokens.some((t) => (WHOLE_WORD.has(s) ? t === s : t.startsWith(s))))) return review('assunto delicado');
  if (NEGATION.some((n) => tokens.includes(n))) return review('pode ser reclamação ou dúvida');

  // As regras chegam na ordem de prioridade (dúvidas antes de elogios).
  const emojiOnly = !words && !question && /\p{Extended_Pictographic}/u.test(raw);
  const matched = rules.filter((r) => (emojiOnly ? r.emoji_only : r.keywords.some((k) => hasPhrase(words, k))));
  const rule = matched[0];
  if (!rule) return review('nenhuma regra serve');
  // Uma regra desligada segura o comentário: ele não cai na regra seguinte.
  if (!rule.active || !rule.replies.length) return review('regra desligada');
  if (rule.praise && question) return review('pergunta sem resposta pronta');

  const text = fillName(pick(rule.replies, c.id), c.author, c.platform);
  return text ? { action: 'reply', ruleId: rule.id, text } : review('resposta vazia');
}
