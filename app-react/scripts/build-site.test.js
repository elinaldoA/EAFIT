// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { GROUPS, loadExercises, loadShell, summarize, renderIndex, buildDictionary, buildSitemap, stampHtml, cspHtml } from './build-site.mjs';

const dir = path.resolve(process.cwd(), 'public/landing');
const read = rel => fs.readFileSync(path.join(dir, rel), 'utf8');
const handPages = ['index.html', ...fs.readdirSync(dir, { withFileTypes: true })
  .filter(d => d.isDirectory() && d.name !== 'exercicios' && fs.existsSync(path.join(dir, d.name, 'index.html')))
  .map(d => `${d.name}/index.html`)];

const all = loadExercises();
const shell = loadShell();
const html = renderIndex(all, shell);
const doc = new DOMParser().parseFromString(html, 'text/html');

describe('casca do site', () => {
  // Cabeçalho, rodapé e <head> comuns são repetidos em cada página escrita à
  // mão (não há build): mudou num lugar, tem que mudar em todos.
  it('os blocos compartilhados são idênticos em todas as páginas', () => {
    for (const p of [...handPages, '404.html']) {
      const page = read(p);
      for (const [name, block] of Object.entries(shell)) {
        expect(page.includes(block), `${p}: bloco site-${name} diferente do da home`).toBe(true);
      }
    }
    for (const [name, out] of [['biblioteca', html]]) {
      for (const [block, text] of Object.entries(shell)) expect(out.includes(text), `${name}: bloco site-${block}`).toBe(true);
    }
  });

  it('todas as páginas têm o CTA "Teste grátis" com "Sem cartão • Sem baixar na loja" e nenhuma cita prazo de teste', () => {
    for (const p of [...handPages, '404.html']) {
      const page = read(p);
      expect(page, p).toContain('Teste grátis');
      expect(page, p).toContain('Sem cartão • Sem baixar na loja');
      expect(page, p).not.toMatch(/\b\d+\s*(dias?|semanas?|meses|mês)\b[^<.]{0,30}(grátis|gratuit|teste|trial)/i);
      expect(page, p).not.toMatch(/(grátis|gratuit|teste|trial)[^<.]{0,30}\b\d+\s*(dias?|semanas?|meses|mês)\b/i);
      expect(page.toLowerCase(), p).not.toContain('trial');
    }
  });

  it('o menu tem Treino · Corrida · Personal · Recursos · Ajuda, Entrar e Teste grátis', () => {
    const d = new DOMParser().parseFromString(read('index.html'), 'text/html');
    const links = [...d.querySelectorAll('.nav-links a')].map(a => [a.textContent.trim(), a.getAttribute('href')]);
    expect(links).toEqual([['Treino', '/treino/'], ['Corrida', '/corrida/'], ['Personal', '/personal/'], ['Recursos', '/recursos/'], ['Ajuda', '/ajuda/']]);
    const actions = [...d.querySelectorAll('.nav-actions .btn')].map(a => a.textContent.trim());
    expect(actions).toEqual(['Entrar', 'Teste grátis']);
  });

  it('o Walk já abriu: sem lista de espera nem contagem, com entrada pelo app', () => {
    const walk = read('walk/index.html');
    expect(walk).toContain('O EAFIT Walk já abriu');
    expect(walk).not.toContain('walk-waitlist-form');
    expect(walk).not.toContain('data-launch');
    expect(walk).toContain('href="/app/"');
    expect(read('index.html')).not.toContain('data-launch');
  });

  it('os números da biblioteca são os mesmos em todo o site (total e com demonstração)', () => {
    const s = summarize(all);
    const total = s.total.toLocaleString('pt-BR');
    const demos = s.demos.toLocaleString('pt-BR');
    for (const p of [...handPages, '404.html']) {
      const text = read(p).replace(/<script[\s\S]*?<\/script>/g, '');
      for (const m of text.matchAll(/(\d[\d.]*)\s+exercícios/g)) expect(m[1], `${p}: ${m[0]}`).toBe(total);
      for (const m of text.matchAll(/(\d[\d.]*)\s+com demonstração/g)) expect(m[1], `${p}: ${m[0]}`).toBe(demos);
    }
    expect(total).toBe('1.115');
    expect(demos).toBe('1.113');
  });

  it('o site não mostra preço, depoimento nem número de usuários inventado', () => {
    for (const p of [...handPages, '404.html']) {
      const text = read(p).replace(/<script[\s\S]*?<\/script>/g, '');
      expect(text, p).not.toMatch(/R\$\s?\d/);
      expect(text, p).not.toMatch(/class="quote"|data-section="testimonials"/);
      expect(text, p).not.toMatch(/\d[\d.]*\+?\s+(pessoas|usuários|alunos)\s+(treinando|ativos)/i);
    }
  });

  it('os links pra grupos da biblioteca apontam pra grupos que existem', () => {
    const ids = new Set(GROUPS.map(g => g.id));
    const links = handPages.flatMap(p => [...read(p).matchAll(/href="\/exercicios\/#([^"]+)"/g)].map(m => m[1]));
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter(id => !ids.has(id))).toEqual([]);
    for (const id of links) expect(doc.getElementById(id)).toBeTruthy();
  });
});

describe('biblioteca de exercícios em números', () => {
  it('lê a biblioteca das migrations', () => {
    expect(all.length).toBeGreaterThan(200);
    const supino = all.find(ex => ex.nome === 'Supino Reto com Barra');
    // nivel_minimo vem do update da migration, não do insert
    expect(supino).toMatchObject({ grupo: 'peito', tipo: 'composto', nivel: 'intermediario', demo: true, video: true });
  });

  it('as contagens fecham com o total', () => {
    const s = summarize(all);
    const sum = rows => rows.reduce((n, r) => n + r.total, 0);
    expect(sum(s.groups)).toBe(s.total);
    expect(sum(s.tipos)).toBe(s.total);
    expect(sum(s.equipamentos)).toBe(s.total);
    expect(sum(s.niveis)).toBe(s.total);
    expect(s.videos).toBeLessThanOrEqual(s.demos);
    expect(s.demos).toBeLessThanOrEqual(s.total);
  });

  it('a biblioteca mostra os números, todos os exercícios e busca', () => {
    const s = summarize(all);
    expect(doc.querySelector('.stat b').textContent).toBe(s.total.toLocaleString('pt-BR'));
    expect(doc.querySelectorAll('.ex-group').length).toBe(s.groups.length);
    expect(doc.querySelectorAll('.ex-list li').length).toBe(s.total);
    expect(doc.querySelectorAll('#ex-chips .chip').length).toBe(s.groups.length + 1);
    expect(doc.querySelector('[data-ex-search]')).toBeTruthy();
  });

  it('todo texto da página gerada tem inglês', () => {
    const win = {};
    new Function('window', read('i18n-en.js'))(win);
    const own = buildDictionary();
    const text = { ...win.LANDING_EN.text, ...own.text };
    const same = new Set([...own.same, 'EAFIT', 'EN', 'App', 'wger.de', 'contato.eafit@gmail.com', 'Instagram', 'TikTok', 'Facebook', 'YouTube', 'Instagram @eafitapp', 'TikTok @eafitapp', 'Facebook @eafitapp', 'YouTube @eafitapp', 'EAFIT Gym', 'EAFIT Run', 'EAFIT Walk']);
    const norm = t => t.replace(/\s+/g, ' ').trim();
    const noLetters = t => !/[A-Za-zÀ-ú]{2}/.test(t);
    const missing = new Set();
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      if (['SCRIPT', 'STYLE'].includes(n.parentNode.nodeName)) continue;
      if (n.parentNode.closest('.ex-list b')) continue; // nome do exercício: a biblioteca é em português
      const t = norm(n.nodeValue);
      if (t && !noLetters(t) && !(t in text) && !same.has(t)) missing.add(t);
    }
    if (!(norm(doc.title) in text)) missing.add(doc.title);
    expect([...missing]).toEqual([]);
  });

  it('o sitemap traz as páginas escritas à mão, a biblioteca', () => {
    const xml = buildSitemap();
    for (const p of handPages.slice(1)) expect(xml).toContain(`https://eafit.com.br/${p.replace('index.html', '')}</loc>`);
    for (const page of ['/treino/', '/corrida/', '/personal/', '/recursos/', '/como-funciona/', '/ajuda/', '/walk/', '/influenciadores/', '/sobre/', '/seguranca/', '/novidades/']) {
      expect(xml, page).toContain(`https://eafit.com.br${page}</loc>`);
    }
    expect(xml).toContain('https://eafit.com.br/exercicios/</loc>');
    expect(xml.match(/<url>/g).length).toBe(handPages.length + 4);
  });

  it('o carimbo de versão alcança os CSS/JS do site em todas as páginas e não mexe no resto', () => {
    const versions = { '/assets/site.css': 'aaa', '/assets/site.js': 'bbb', '/i18n-en.js': 'ccc', '/exercicios/i18n-en.js': 'ddd' };
    for (const p of [...handPages, '404.html']) {
      const out = stampHtml(read(p), versions);
      expect(out, p).toContain('href="/assets/site.css?v=aaa"');
      expect(out, p).toContain('src="/assets/site.js?v=bbb"');
      expect(out, p).toContain('src="/i18n-en.js?v=ccc"');
      expect(out, p).not.toContain('"/assets/site.css"');
      expect(out, p).not.toContain('"/assets/site.js"');
    }
    const stamped = stampHtml(html, versions);
    expect(stamped).toContain('src="/exercicios/i18n-en.js?v=ddd"');
    expect(stampHtml(stamped, {})).toBe(stamped);
  });
});

describe('CSP das páginas estáticas', () => {
  const html = '<head>\r\n<meta charset="UTF-8" />\r\n<script>\r\nvar a;\r\n</script>\r\n<script src="/assets/site.js" defer></script>\r\n<script type="application/ld+json">{}</script>\r\n</head>';

  it('libera só o script inline pelo hash (calculado com LF) e restringe os formulários', () => {
    const out = cspHtml(html);
    expect(out.match(/'sha256-/g)).toHaveLength(1);
    expect(out).toContain(`'sha256-${createHash('sha256').update('\nvar a;\n').digest('base64')}'`);
    expect(out).toContain("form-action 'self'");
    expect(out).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(cspHtml(out)).toBe(out);
  });
});
