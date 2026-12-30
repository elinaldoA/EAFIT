// Gera a parte do site que sai de dados, dentro de public/landing/ (o deploy
// sobe essa pasta pra raiz do domínio):
//   - exercicios/index.html: a biblioteca de exercícios pesquisável (busca e
//     filtro por grupo muscular, tudo no navegador) com link pra cada exercício
//   - exercicios/<nome>/index.html: uma página por exercício (SEO): grupo,
//     tipo, equipamento, nível, séries, descanso e a dica de execução da
//     biblioteca; demonstração em vídeo só quando é mídia própria do EAFIT
//   - exercicios/i18n-en.js: inglês dos textos fixos dessas páginas (soma ao landing/i18n-en.js)
//   - sitemap.xml: páginas escritas à mão + a biblioteca + uma por exercício
// Roda antes do `vite build` (npm run build) ou avulso com `npm run site`.
// Depois do `vite build`, `--stamp` carimba a versão dos CSS/JS em dist/landing.
// A saída não é versionada (ver .gitignore).
//
// Fontes: a biblioteca semeada em supabase/migrations/*exercise_library*.sql
// e as demonstrações de src/data/exerciseMedia.js, exerciseGifs.js, exerciseVideos.js e exerciseYoutube.js.
// Cabeçalho, rodapé e <head> comuns são copiados da home (blocos site-head,
// site-header e site-footer de public/landing/index.html).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EXERCISE_GIFS } from '../src/data/exerciseGifs.js';
import { EXERCISE_VIDEOS } from '../src/data/exerciseVideos.js';
import { EXERCISE_YOUTUBE } from '../src/data/exerciseYoutube.js';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(APP, '..');
const LANDING = path.join(APP, 'public/landing');
const SITE = 'https://eafit.com.br';

// Ordem de exibição; `id` é o grupo_muscular da biblioteca e a âncora em /exercicios/#id.
export const GROUPS = [
  { id: 'peito', label: 'Peito', en: 'Chest' },
  { id: 'costas', label: 'Costas', en: 'Back' },
  { id: 'ombro', label: 'Ombros', en: 'Shoulders' },
  { id: 'biceps', label: 'Bíceps', en: 'Biceps' },
  { id: 'triceps', label: 'Tríceps', en: 'Triceps' },
  { id: 'antebraco', label: 'Antebraço', en: 'Forearms' },
  { id: 'quadriceps', label: 'Quadríceps', en: 'Quads' },
  { id: 'posterior_coxa', label: 'Posterior de coxa', en: 'Hamstrings' },
  { id: 'gluteos', label: 'Glúteos', en: 'Glutes' },
  { id: 'panturrilha', label: 'Panturrilha', en: 'Calves' },
  { id: 'core', label: 'Abdômen e core', en: 'Abs and core' },
  { id: 'cardio', label: 'Cardio', en: 'Cardio' },
  { id: 'mobilidade', label: 'Mobilidade e alongamento', en: 'Mobility and stretching' },
];
// [rótulo da linha, inglês, rótulo depois do número no card do grupo, inglês]
const TIPOS = {
  composto: ['Compostos', 'Compound', 'compostos', 'compound'],
  isolado: ['Isolados', 'Isolation', 'isolados', 'isolation'],
  cardio: ['Cardio', 'Cardio', 'de cardio', 'cardio'],
};
const EQUIPAMENTOS = {
  barra: ['Barra', 'Barbell'],
  halteres: ['Halteres', 'Dumbbells'],
  'máquina': ['Máquina', 'Machine'],
  'peso corporal': ['Peso corporal', 'Bodyweight'],
  polia: ['Polia', 'Cable'],
  'elástico': ['Elástico', 'Resistance band'],
  kettlebell: ['Kettlebell', 'Kettlebell'],
  caneleira: ['Caneleira', 'Ankle weights'],
  bola: ['Bola', 'Exercise ball'],
  piscina: ['Piscina', 'Pool'],
  anilha: ['Anilha', 'Weight plate'],
  'fita de suspensão': ['Fita de suspensão', 'Suspension trainer'],
  'medicine ball': ['Medicine ball', 'Medicine ball'],
  'trenó': ['Trenó', 'Sled'],
  rolo: ['Rolo de liberação', 'Foam roller'],
};
const SEM_EQUIPAMENTO = ['Sem equipamento', 'No equipment'];
// Rótulo no singular, pra ficha de um exercício só.
const TIPO_UM = { composto: ['Composto', 'Compound'], isolado: ['Isolado', 'Isolation'], cardio: ['Cardio', 'Cardio'] };
const NIVEIS = {
  iniciante: ['Iniciante', 'Beginner'],
  intermediario: ['Intermediário', 'Intermediate'],
  avancado: ['Avançado', 'Advanced'],
};

// Texto fixo das páginas geradas → inglês. O teste scripts/build-site.test.js
// falha se algum texto visível da biblioteca ficar sem entrada. Nome e dica de
// cada exercício seguem em português (a biblioteca é em português).
const UI_EN = {
  'Biblioteca de exercícios do EAFIT: busque entre {n}': 'The EAFIT exercise library: search among {n}',
  'Biblioteca': 'Library',
  'Biblioteca de exercícios': 'Exercise library',
  'Busque por nome ou filtre por grupo muscular. Veja o equipamento e o nível de cada exercício.':
    'Search by name or filter by muscle group. Each exercise has its own page, with muscle group, equipment, level, sets and a form tip.',
  'exercícios': 'exercises',
  'grupos musculares': 'muscle groups',
  'tipos de equipamento': 'kinds of equipment',
  'com demonstração': 'with a demo',
  'Buscar exercício': 'Search exercise',
  'Filtrar por grupo muscular': 'Filter by muscle group',
  'Todos': 'All',
  'Nenhum exercício encontrado. Tente outro nome ou outro grupo.': 'No exercise found. Try another name or another group.',
  'Grupo muscular': 'Muscle group',
  'Tipo': 'Type',
  'Equipamento': 'Equipment',
  'Nível': 'Level',
  'Séries': 'Sets',
  'Repetições': 'Reps',
  'Descanso': 'Rest',
  'Dica de execução': 'Form tip',
  'Demonstração': 'Demo',
  'Veja a demonstração deste exercício no app, no modo treino ao vivo.': 'See this exercise’s demo in the app, in live workout mode.',
  'Outros exercícios de': 'More exercises for',
  'Ver toda a biblioteca': 'See the whole library',
  'Exercícios': 'Exercises',
  'Seu navegador não reproduz este vídeo.': 'Your browser cannot play this video.',
};

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- dados ----------

// Linhas do seed: ('Nome', 'grupo', 'tipo', equip|null, 'series', 'reps',
// 'descanso', 'tecnica', is_post_workout[, 'nivel_minimo']) — mesmo formato
// lido por src/data/exerciseI18n.test.js.
function readLibrary() {
  const dir = path.join(REPO, 'supabase/migrations');
  const sq = "'((?:[^']|'')*)'";
  const unq = s => s.replace(/''/g, "'");
  const rowRe = new RegExp(`^\\(${sq},\\s*'([a-z_]+)',\\s*'(composto|isolado|cardio)',\\s*(?:${sq}|null),\\s*${sq},\\s*${sq},\\s*${sq},\\s*${sq},\\s*(?:true|false)(?:,\\s*'([a-z]+)')?\\)`, 'gm');
  const levelRe = /update public\.exercise_library set nivel_minimo = '([a-z]+)' where nome in \(([^;]*)\);/g;
  const rows = new Map();
  for (const file of fs.readdirSync(dir).sort()) {
    if (!file.includes('exercise_library')) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const m of sql.matchAll(rowRe)) {
      const nome = unq(m[1]);
      if (rows.has(nome)) continue; // on conflict (nome) do nothing
      rows.set(nome, { nome, grupo: m[2], tipo: m[3], equipamento: m[4] ? unq(m[4]) : null, series: unq(m[5]), reps: unq(m[6]), descanso: unq(m[7]), tecnica: unq(m[8]), nivel: m[9] || 'iniciante' });
    }
    for (const m of sql.matchAll(levelRe)) {
      for (const n of m[2].matchAll(new RegExp(sq, 'g'))) {
        const row = rows.get(unq(n[1]));
        if (row) row.nivel = m[1];
      }
    }
  }
  return [...rows.values()];
}

// exerciseMedia.js importa sem extensão (o Vite resolve, o Node não), então os
// nomes com imagens são lidos do texto, como no teste de tradução.
function readFrames() {
  const src = fs.readFileSync(path.join(APP, 'src/data/exerciseMedia.js'), 'utf8');
  const body = src.slice(src.indexOf('export const EXERCISE_MEDIA = {'), src.indexOf('\n};'));
  return new Set([...body.matchAll(/^\s*'([^']+)'\s*:\s*'/gm)].map(m => m[1]));
}

export function loadExercises() {
  const frames = readFrames();
  return readLibrary().map(row => {
    if (!GROUPS.some(g => g.id === row.grupo)) throw new Error(`grupo sem rótulo em GROUPS: ${row.grupo} (${row.nome})`);
    if (row.equipamento && !EQUIPAMENTOS[row.equipamento]) throw new Error(`equipamento sem rótulo: ${row.equipamento} (${row.nome})`);
    const video = Boolean(EXERCISE_GIFS[row.nome] || EXERCISE_VIDEOS[row.nome] || EXERCISE_YOUTUBE[row.nome]);
    return { ...row, video, demo: video || frames.has(row.nome) };
  });
}

// Só contagens: é tudo o que a página pública mostra.
export function summarize(all) {
  const count = (list, key) => list.reduce((acc, ex) => { acc[ex[key] ?? ''] = (acc[ex[key] ?? ''] || 0) + 1; return acc; }, {});
  const byTipo = count(all, 'tipo');
  const byEquip = count(all, 'equipamento');
  const byNivel = count(all, 'nivel');
  return {
    total: all.length,
    demos: all.filter(ex => ex.demo).length,
    videos: all.filter(ex => ex.video).length,
    groups: GROUPS.map(g => {
      const items = all.filter(ex => ex.grupo === g.id);
      return { ...g, total: items.length, tipos: count(items, 'tipo') };
    }).filter(g => g.total),
    tipos: Object.keys(TIPOS).filter(k => byTipo[k]).map(k => ({ label: TIPOS[k][0], total: byTipo[k] })),
    equipamentos: Object.entries(byEquip)
      .map(([k, total]) => ({ label: (EQUIPAMENTOS[k] || SEM_EQUIPAMENTO)[0], total }))
      .sort((a, b) => b.total - a.total),
    niveis: Object.keys(NIVEIS).filter(k => byNivel[k]).map(k => ({ label: NIVEIS[k][0], total: byNivel[k] })),
  };
}

// ---------- casca comum (copiada da home) ----------

export function loadShell() {
  const home = fs.readFileSync(path.join(LANDING, 'index.html'), 'utf8');
  const block = name => {
    const m = home.match(new RegExp(`[ \\t]*<!-- ${name}[^>]*-->[\\s\\S]*?<!-- /${name} -->`));
    if (!m) throw new Error(`bloco ${name} não encontrado em public/landing/index.html`);
    return m[0];
  };
  return { head: block('site-head'), header: block('site-header'), footer: block('site-footer') };
}

// ---------- páginas ----------

const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fmt = n => n.toLocaleString('pt-BR');
const groupOf = id => GROUPS.find(g => g.id === id);
const equipLabel = ex => (ex.equipamento ? EQUIPAMENTOS[ex.equipamento] : SEM_EQUIPAMENTO)[0];

const head = (title, desc, url, shell, extra = '') => `<!doctype html>
<!-- Gerado por scripts/build-site.mjs. Não edite: mude o script e rode \`npm run site\`. -->
<html lang="pt-br" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}" />
  <link rel="canonical" href="${SITE}${url}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(desc)}" />
  <meta property="og:url" content="${SITE}${url}" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(desc)}" />

${shell.head}
  <script src="/exercicios/i18n-en.js" defer></script>
${extra}</head>`;

const ld = obj => `  <script type="application/ld+json">\n  ${JSON.stringify(obj)}\n  </script>\n`;
const crumbs = items => ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${url}` })) });
const SEARCH_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.5" y2="16.5"/></svg>';

export function renderIndex(all, shell) {
  const s = summarize(all);
  const tile = (n, label) => `          <div class="stat"><b>${n}</b><span>${label}</span></div>`;
  const title = `Biblioteca de exercícios do EAFIT: busque entre ${fmt(s.total)}`;
  const desc = `${fmt(s.total)} exercícios de musculação e cardio em ${s.groups.length} grupos musculares, ${fmt(s.demos)} com demonstração. Busque por nome ou filtre por grupo e veja equipamento e nível de cada um.`;
  const lists = s.groups.map(g => {
    const items = all.filter(ex => ex.grupo === g.id).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return `        <section class="ex-group" id="${g.id}" data-group="${g.id}">
          <h2>${g.label} <small>${items.length}</small></h2>
          <ul class="ex-list">
${items.map(ex => `            <li data-n="${esc(fold(ex.nome))}"><b>${esc(ex.nome)}</b><span><em>${equipLabel(ex)}</em> · <em>${NIVEIS[ex.nivel][0]}</em></span></li>`).join('\n')}
          </ul>
        </section>`;
  }).join('\n');
  return `${head(title, desc, '/exercicios/', shell, ld({ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Biblioteca de exercícios do EAFIT', url: `${SITE}/exercicios/`, inLanguage: 'pt-BR' }) + crumbs([['EAFIT', '/'], ['Exercícios', '/exercicios/']]))}
<body>
${shell.header}

  <main id="top" tabindex="-1">
    <section class="page-hero">
      <div class="wrap">
        <span class="eyebrow">Biblioteca</span>
        <h1>Biblioteca de exercícios</h1>
        <p class="lead">Busque por nome ou filtre por grupo muscular. Veja o equipamento e o nível de cada exercício.</p>
        <div class="stats-grid">
${[tile(fmt(s.total), 'exercícios'), tile(s.groups.length, 'grupos musculares'), tile(s.equipamentos.length, 'tipos de equipamento'), tile(fmt(s.demos), 'com demonstração')].join('\n')}
        </div>
      </div>
    </section>

    <section class="lib-section" data-section="biblioteca">
      <div class="wrap">
        <div class="ex-tools">
          <div class="search-box">
            ${SEARCH_ICON}
            <input type="search" id="ex-q" data-ex-search placeholder="Buscar exercício" aria-label="Buscar exercício" autocomplete="off" />
          </div>
          <ul class="chip-row" role="group" aria-label="Filtrar por grupo muscular" id="ex-chips">
            <li><button type="button" class="chip is-on" data-group="" aria-pressed="true">Todos</button></li>
${s.groups.map(g => `            <li><button type="button" class="chip" data-group="${g.id}" aria-pressed="false">${g.label}</button></li>`).join('\n')}
          </ul>
        </div>
        <p class="ex-count" id="ex-count" role="status" aria-live="polite" data-total="${s.total}"></p>
        <p class="ex-empty" id="ex-empty" hidden>Nenhum exercício encontrado. Tente outro nome ou outro grupo.</p>
        <div id="ex-groups">
${lists}
        </div>
      </div>
    </section>
  </main>

${shell.footer}
</body>
</html>
`;
}

// Inglês da página gerada, somado ao dicionário da landing (mesma regra: a
// chave é o texto do nó em português). `same`: rótulos iguais nos dois idiomas.
export function buildDictionary() {
  const text = { ...UI_EN };
  const same = new Set();
  // título com o total: o texto real do <title> leva o número
  for (const k of Object.keys(UI_EN)) if (k.includes('{n}')) {
    const n = fmt(loadExercises().length);
    text[k.replace('{n}', n)] = UI_EN[k].replace('{n}', n.replace('.', ','));
    delete text[k];
  }
  const put = (pt, en) => { if (pt !== en) text[pt] = en; else same.add(pt); };
  for (const g of GROUPS) put(g.label, g.en);
  for (const t of Object.values(TIPOS)) { put(t[0], t[1]); put(t[2], t[3]); }
  for (const [pt, en] of Object.values(TIPO_UM)) put(pt, en);
  for (const [pt, en] of [...Object.values(EQUIPAMENTOS), SEM_EQUIPAMENTO, ...Object.values(NIVEIS)]) put(pt, en);
  return { text, same };
}

function dictionaryFile(dict) {
  return `/* Gerado por scripts/build-site.mjs: inglês da biblioteca de exercícios. */
(function () {
  var d = window.LANDING_EN;
  if (d) Object.assign(d.text, ${JSON.stringify(dict.text, null, 1)});
})();
`;
}

// Páginas escritas à mão: toda pasta de public/landing com index.html.
function handPages() {
  return fs.readdirSync(LANDING, { withFileTypes: true })
    .filter(d => d.isDirectory() && d.name !== 'exercicios' && fs.existsSync(path.join(LANDING, d.name, 'index.html')))
    .map(d => `/${d.name}/`).sort();
}

export function buildSitemap(pages = handPages()) {
  const urls = [
    ['/', '1.0'],
    ...pages.map(p => [p, '0.8']),
    ['/exercicios/', '0.8'],
    ['/app/', '0.6'],
    ['/app/legal/termos.html', '0.2'],
    ['/app/legal/privacidade.html', '0.2'],
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Gerado por app-react/scripts/build-site.mjs; publicado na raiz do domínio pelo deploy.yml. -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([loc, priority]) => `  <url><loc>${SITE}${loc}</loc><priority>${priority}</priority></url>`).join('\n')}
</urlset>
`;
}

export function build() {
  const all = loadExercises();
  const shell = loadShell();
  const out = path.join(LANDING, 'exercicios');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), renderIndex(all, shell));
  fs.writeFileSync(path.join(out, 'i18n-en.js'), dictionaryFile(buildDictionary()));
  fs.writeFileSync(path.join(LANDING, 'sitemap.xml'), buildSitemap(handPages()));
  return all.length;
}

// Depois do `vite build`: acrescenta ?v=<hash do conteúdo> aos CSS/JS do site
// em todo HTML de dist/landing. O GitHub Pages deixa o navegador guardar os
// arquivos por 10 minutos; sem isso, logo após um deploy o visitante podia
// receber o HTML novo com o site.css antigo (menu quebrado). Só mexe em dist.
const STAMPED = ['/assets/site.css', '/assets/site.js', '/i18n-en.js', '/exercicios/i18n-en.js'];

export function stampHtml(html, versions) {
  return STAMPED.reduce((acc, url) => (versions[url]
    ? acc.replaceAll(`"${url}"`, `"${url}?v=${versions[url]}"`)
    : acc), html);
}

// CSP das páginas estáticas (site e legal). Entra só em dist, depois do build:
// o hash de cada <script> inline é calculado aqui, então mudar um script não
// quebra a página. Estilo inline fica liberado (há style="" e <style> no HTML).
const SUPABASE = 'https://btzdetvoneyhzthsmdrp.supabase.co';

export function cspHtml(html) {
  if (html.includes('Content-Security-Policy')) return html;
  // o navegador calcula o hash sobre o texto com quebras de linha normalizadas (LF)
  const hashes = [...new Set([...html.replace(/\r\n?/g, '\n').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attrs]) => !/\bsrc=|ld\+json/i.test(attrs))
    .map(([, , code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`))];
  const policy = [
    "default-src 'self'", ["script-src 'self'", ...hashes].join(' '), "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${SUPABASE}`, `connect-src 'self' ${SUPABASE}`, "font-src 'self'",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'",
  ].join('; ');
  return html.replace(/<meta charset=[^>]*>/i, m => `${m}\n<meta http-equiv="Content-Security-Policy" content="${policy}" />`);
}

export function addCsp(dir) {
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) count += addCsp(full);
    else if (entry.name.endsWith('.html')) { fs.writeFileSync(full, cspHtml(fs.readFileSync(full, 'utf8'))); count++; }
  }
  return count;
}

// Minifica o site.css de dist (106 kB -> 82 kB) com o lightningcss que o Vite
// já traz. Sem ele (ou se falhar) o arquivo segue como está.
export function minifyCss(file) {
  try {
    const { transform } = createRequire(import.meta.url)('lightningcss');
    const code = fs.readFileSync(file);
    fs.writeFileSync(file, transform({ filename: file, code, minify: true }).code);
  } catch { /* segue com o CSS original */ }
}

export function stamp(distLanding) {
  const cssFile = path.join(distLanding, 'assets/site.css');
  if (fs.existsSync(cssFile)) minifyCss(cssFile);
  const versions = {};
  for (const url of STAMPED) {
    const file = path.join(distLanding, url);
    if (fs.existsSync(file)) versions[url] = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
  }
  let count = 0;
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.html')) { fs.writeFileSync(full, stampHtml(fs.readFileSync(full, 'utf8'), versions)); count++; }
    }
  };
  walk(distLanding);
  return count;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--stamp') {
    console.log(`site: versão dos assets carimbada em ${stamp(path.join(APP, 'dist/landing'))} páginas de dist/landing/`);
    console.log(`site: CSP em ${addCsp(path.join(APP, 'dist/landing')) + addCsp(path.join(APP, 'dist/legal'))} páginas de dist/landing/ e dist/legal/`);
  } else {
    console.log(`site: biblioteca pesquisável com ${build()} exercícios + sitemap em public/landing/`);
  }
}
