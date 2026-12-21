// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Guarda: todo texto visível das páginas escritas à mão do site (a home, a
// 404 e cada pasta de public/landing com index.html) tem inglês em
// public/landing/i18n-en.js, ou está na lista dos que não mudam: nomes,
// números, e-mail. Vale também pro título e pras descrições do <head>.
// Texto novo sem tradução faz o teste falhar. As páginas geradas da biblioteca
// de exercícios têm dicionário próprio (scripts/build-site.test.js).
const dir = path.resolve(process.cwd(), 'public/landing');
const pages = ['index.html', '404.html', ...fs.readdirSync(dir, { withFileTypes: true })
  .filter(d => d.isDirectory() && d.name !== 'exercicios' && fs.existsSync(path.join(dir, d.name, 'index.html')))
  .map(d => `${d.name}/index.html`)];
const dictSrc = fs.readFileSync(path.join(dir, 'i18n-en.js'), 'utf8');

const win = {};
new Function('window', dictSrc)(win);
const dict = win.LANDING_EN;

const norm = s => s.replace(/\s+/g, ' ').trim();
const docs = pages.map(p => new DOMParser().parseFromString(fs.readFileSync(path.join(dir, p), 'utf8'), 'text/html'));

const SAME = new Set([
  'EAFIT', 'EA', 'App', 'wger.de', 'contato.eafit@gmail.com', 'Instagram', 'TikTok', 'Facebook', 'YouTube', '@eafitapp', 'eafit.com.br/app', 'P7K2QX',
  'Rafael', 'Mariana', 'Carlos', 'Rafa', 'Bruno', 'Carol', 'Lia', 'Cardio',
  'Instagram @eafitapp', 'TikTok @eafitapp', 'Facebook @eafitapp', 'YouTube @eafitapp', 'EAFIT Gym', 'EAFIT Run', 'EAFIT Walk',
  'EN', '26 kg', '140 kg', '110 kg', '36 kg', '+200ml', '+300ml', '+500ml', '+750ml', '· CC BY-SA 4.0',
]);
const noLetters = t => !/[A-Za-zÀ-ú]{2}/.test(t);
const HEAD_TEXTS = ['meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]',
  'meta[name="twitter:title"]', 'meta[name="twitter:description"]'];

function visibleTexts() {
  const out = new Set();
  for (const doc of docs) {
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(n.parentNode.nodeName)) continue;
      const t = norm(n.nodeValue);
      if (t && !noLetters(t)) out.add(t);
    }
    out.add(norm(doc.title));
    for (const sel of HEAD_TEXTS) out.add(norm(doc.querySelector(sel).getAttribute('content')));
  }
  return out;
}

describe('site em inglês', () => {
  it('enxerga todas as páginas escritas à mão', () => {
    expect(pages.length).toBeGreaterThanOrEqual(5);
  });

  it('todo texto visível tem tradução', () => {
    const missing = [...visibleTexts()].filter(t => !(t in dict.text) && !SAME.has(t));
    expect(missing).toEqual([]);
  });

  it('todo atributo de acessibilidade tem tradução', () => {
    const attrs = new Set();
    for (const doc of docs) {
      doc.body.querySelectorAll('[alt],[aria-label],[title],[placeholder]').forEach(el => {
        for (const a of ['alt', 'aria-label', 'title', 'placeholder']) {
          const v = el.getAttribute(a);
          if (v && !noLetters(v)) attrs.add(v);
        }
      });
    }
    // o rótulo do botão de idioma é bilíngue de propósito
    attrs.delete('EN: switch to English / Mudar para inglês');
    expect([...attrs].filter(v => !(v in dict.attrs) && !SAME.has(v))).toEqual([]);
  });

  it('o dicionário não tem entradas vazias nem chaves que não existem mais nas páginas', () => {
    const texts = visibleTexts();
    const empty = Object.entries(dict.text).filter(([, v]) => !v || !v.trim()).map(([k]) => k);
    expect(empty).toEqual([]);
    // textos que só aparecem via JS (faixa de números, botão do vídeo, faixa do tema de temporada) ou vindos do admin
    const dynamic = new Set(['Esse e-mail já está na lista. A gente avisa quando o EAFIT Walk abrir.', 'Pronto! Você está na lista e recebe um aviso quando o EAFIT Walk abrir.', '⏸ Pausar telas', '▶ Continuar telas', 'pessoas treinando', 'treinos concluídos', 'séries registradas', '▶ Reproduzir', 'Perfil',
      'Enviando…', 'Mensagem enviada. A resposta chega no seu e-mail.', 'Não deu pra enviar agora. Tente de novo ou escreva para contato.eafit@gmail.com.',
      'Semana do Dia das Bruxas no EAFIT!', 'Treine no dia 31/10 ou faça 3 treinos até 02/11 e ganhe a conquista Treino das Bruxas no app.',
      'Novembro Azul no EAFIT!', 'Mês de cuidar da saúde do homem. Faça 12 treinos em novembro e ganhe a conquista Novembro Azul no app.',
      'Outubro Rosa no EAFIT!', 'Mês de conscientização sobre o câncer de mama. Treine durante a campanha e ganhe a conquista Outubro Rosa no app.',
      "Carnaval no EAFIT!", "Bloco na rua e treino em dia: treine durante o Carnaval e ganhe a conquista Carnaval no app.",
      "Páscoa no EAFIT!", "Hora de queimar o chocolate: treine na semana da Páscoa e ganhe a conquista Páscoa no app.",
      "Semana dos Namorados no EAFIT!", "Chame seu amor pra treinar e ganhe a conquista Namorados no app.",
      "Arraiá do EAFIT!", "Treine durante as festas juninas e ganhe a conquista Arraiá no app. Anarriê!",
      "Natal no EAFIT!", "Treine na semana do Natal e ganhe a conquista Treino de Natal no app.",
      "Feliz Ano Novo!", "Comece o ano treinando e ganhe a conquista Ano Novo no app.",
    ]);
    const orphans = Object.keys(dict.text).filter(k => !texts.has(k) && !dynamic.has(k));
    expect(orphans).toEqual([]);
  });
});
