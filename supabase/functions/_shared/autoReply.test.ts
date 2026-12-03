import { assertEquals } from 'jsr:@std/assert@1';
import { decide, fillName, type ReplyRule } from './autoReply.ts';

const rule = (id: string, keywords: string[], extra: Partial<ReplyRule> = {}): ReplyRule => ({
  id, keywords, replies: [`resposta ${id}, {nome}!`], emoji_only: false, praise: false, active: true, ...extra,
});
const RULES = [
  rule('preco', ['quanto custa'], { active: false, replies: [] }),
  rule('baixar', ['como baixo', 'qual o link']),
  rule('elogio', ['amei', 'top', 'parabens', 'quanto'], { praise: true, emoji_only: true }),
];
const run = (text: string, platform = 'facebook') => decide({ id: 'c1', text, author: 'Ana Souza', platform }, RULES);
const ruleOf = (text: string) => {
  const d = run(text);
  return d.action === 'reply' ? d.ruleId : d.reason;
};

Deno.test('responde sozinho o que é simples', () => {
  assertEquals(run('Como baixo o app?'), { action: 'reply', ruleId: 'baixar', text: 'Resposta baixar, Ana!' });
  assertEquals(ruleOf('Parabéns!!'), 'elogio');
  assertEquals(ruleOf('🔥👏'), 'elogio');
  assertEquals(ruleOf('Amei! como baixo?'), 'baixar');
});

Deno.test('deixa para uma pessoa o que é delicado ou incerto', () => {
  assertEquals(ruleOf('amei mas sinto dor no joelho'), 'assunto delicado');
  assertEquals(ruleOf('quero cancelar'), 'assunto delicado');
  assertEquals(ruleOf('o app trava, top'), 'assunto delicado');
  assertEquals(ruleOf('não gostei'), 'pode ser reclamação ou dúvida');
  assertEquals(ruleOf('amei 👎'), 'tom negativo');
  assertEquals(ruleOf('@bia olha isso, top'), 'marcou alguém');
  assertEquals(ruleOf('top https://x.com'), 'tem link');
  assertEquals(ruleOf('top '.repeat(60)), 'comentário longo');
  assertEquals(ruleOf('serve para quem tem 60 anos?'), 'nenhuma regra serve');
  assertEquals(ruleOf('é top mesmo?'), 'pergunta sem resposta pronta');
  assertEquals(ruleOf('topzera'), 'nenhuma regra serve');
});

Deno.test('regra desligada não deixa o comentário cair em outra', () => {
  assertEquals(ruleOf('quanto custa?'), 'regra desligada');
});

Deno.test('"dor" não pega "dormir"', () => {
  assertEquals(ruleOf('amei, vou dormir cedo'), 'elogio');
});

Deno.test('no Instagram a resposta sai sem o @', () => {
  assertEquals(fillName('Valeu, {nome}! 💪', '@bia_123', 'instagram'), 'Valeu! 💪');
  assertEquals(fillName('{nome}, é só abrir o link', '@bia', 'instagram'), 'É só abrir o link');
});
