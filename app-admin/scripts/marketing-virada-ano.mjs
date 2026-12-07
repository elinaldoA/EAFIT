// Carrosséis do feed de 21/12/2026 a 02/01/2027 (marketing/feed) e as legendas do período.
// Os Reels são gerados por marketing-duda.mjs.
//
//   HF=<pasta com node_modules/gsap> node app-admin/scripts/marketing-virada-ano.mjs
//   ONLY=<slug>
//
// Nunca falar de preço; nada de "compensar" ou "queimar" a ceia; o Natal não vende nada.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HF = process.env.HF;
const WORK = join(HF, 'work');
const PRINTS = join(root, 'app-react', 'public', 'landing', 'img', 'app');
const FONTS = join(root, 'app-react', 'node_modules', '@fontsource-variable');
const { chromium } = createRequire(join(root, 'app-react', 'package.json'))('playwright');

// ---------- conteúdo ----------
// Reels: usados só nas legendas.
const REELS = [
  { date: '2026-12-21', slug: 'treino-curto', kicker: 'Semana de Natal', hook: 'Só tem 20 minutos?', head: 'Faça o essencial', items: ['Aqueça de verdade', 'Priorize os exercícios grandes', 'Deixe os extras para depois'], print: 'treino', screen: 'O treino do dia encurta', end: 'Curto também conta', },
  { date: '2026-12-22', slug: 'calor-agua', kicker: 'Verão', hook: 'Esperando a sede para beber água?', head: 'No calor', items: ['Beba antes do treino', 'Goles durante', 'Continue depois'], print: 'agua', screen: 'Um toque por copo', end: 'Água o dia todo', },
  { date: '2026-12-23', slug: 'ceia-sem-culpa', kicker: 'Natal', hook: 'Culpa antes mesmo da ceia?', head: 'Vá leve', items: ['Coma o que você gosta', 'Sem pular refeições antes', 'No outro dia, rotina normal'], print: 'nutricao-diario', screen: 'Seu diário, sem julgamento', end: 'Aproveite a mesa', },
  { date: '2026-12-24', slug: 'vespera', kicker: 'Véspera de Natal', hook: 'Hoje o plano é estar junto', head: 'Se der vontade de se mexer', items: ['Uma caminhada em família', 'Brincar com as crianças', 'Ou só descansar'], print: 'historico', screen: 'O ano que você construiu', end: 'Feliz Natal', quiet: true, },
  { date: '2026-12-25', slug: 'natal-descanso', kicker: 'Natal', hook: 'Descansar faz parte do treino', head: 'Hoje, aproveite', items: ['Durma sem pressa', 'Esteja com quem você gosta', 'O treino espera'], print: 'historico', screen: 'Seu histórico fica guardado', end: 'Boas festas', quiet: true, },
  { date: '2026-12-26', slug: 'volta-sem-pressa', kicker: 'Pós-Natal', hook: 'Voltou da ceia querendo treinar dobrado?', head: 'Volte normal', items: ['Mesma carga de sempre', 'Sem série extra por culpa', 'Água e sono em dia'], print: 'treino', screen: 'É só seguir a sua ficha', end: 'Rotina, não castigo', },
  { date: '2026-12-27', slug: 'corrida-no-calor', kicker: 'Corrida', hook: 'Correr no sol do meio-dia?', head: 'No verão', items: ['Manhã cedo ou fim da tarde', 'Ritmo mais leve', 'Boné, protetor e água'], print: 'run-inicio', screen: 'O clima aparece antes de sair', end: 'Escolha bem a hora', },
  { date: '2026-12-28', slug: 'sem-balanca', kicker: 'Evolução', hook: 'A balança é a única medida?', head: 'Olhe também', items: ['A carga que subiu', 'As semanas que você treinou', 'Como a roupa veste'], print: 'evolucao', screen: 'Sua evolução em gráficos', end: 'Evoluir é mais que peso', },
  { date: '2026-12-29', slug: 'meta-pequena', kicker: '2027', hook: 'Meta de treinar todo dia?', head: 'Troque por', items: ['3 treinos por semana', 'Dias marcados', 'Revisão no fim do mês'], print: 'historico', screen: 'Veja o que foi feito', end: 'Meta que cabe, fica', },
  { date: '2026-12-31', slug: 'ultimo-do-ano', kicker: '31 de dezembro', hook: 'Último treino do ano?', head: 'Pode ser simples', items: ['Uma corrida leve', 'Um treino curto', 'Ou um alongamento'], print: 'ao-vivo', screen: 'Registre e feche o ano', end: 'Feche do seu jeito', },
  { date: '2027-01-01', slug: 'comece-leve', kicker: 'Feliz 2027', hook: 'Primeiro dia: com tudo?', head: 'Comece leve', items: ['Menos carga do que você aguenta', 'Aprenda o movimento', 'Suba aos poucos'], print: 'ao-vivo', screen: 'Série por série', end: 'O ano é longo', },
  { date: '2027-01-02', slug: 'primeiros-5k', kicker: 'Corrida', hook: 'Quer correr 5 km em 2027?', head: 'Para começar', items: ['Alterne trote e caminhada', '3 vezes por semana', 'Aumente devagar'], print: 'run-desafios', screen: 'Desafios para seguir firme', end: 'Um km de cada vez', },
];

// Carrossel: capa, 4 dicas, fecho com a tela do app.
const FEED = [
  ['2026-12-21', 'treino-20-min', 'Treino em 20 minutos', [['Aqueça', '3 a 5 minutos de mobilidade e séries leves.'], ['Escolha os grandes', 'Agachamento, supino e remada trabalham vários músculos.'], ['Combine exercícios', 'Alterne um de empurrar com um de puxar.'], ['Pare aqui', 'Extras ficam para um dia com mais tempo.']], 'treino', 'Enxugue o treino do dia no app.'],
  ['2026-12-23', 'ceia', 'Ceia sem culpa', [['Não chegue com fome', 'Faça as refeições normais durante o dia.'], ['Escolha o que importa', 'Sirva primeiro o que você só come nessa época.'], ['Coma devagar', 'Dá tempo de aproveitar e perceber a saciedade.'], ['Dia seguinte', 'Rotina normal. Nada de punição.']], 'nutricao-diario', 'Acompanhe a sua rotina no app.'],
  ['2026-12-24', 'natal-pausa', 'Feliz Natal', [['Descanse', 'Uma pausa não apaga o que você construiu.'], ['Esteja presente', 'Guarde o celular na hora da mesa.'], ['Mexa-se se quiser', 'Uma caminhada em boa companhia já é ótima.'], ['Obrigado', 'Por treinar com a gente em 2026.']], null, 'Boas festas, da equipe EAFIT.'],
  ['2026-12-25', 'natal-gentileza', 'Seja gentil com você', [['Sem contas', 'Hoje não é dia de somar calorias.'], ['Sem comparação', 'Cada pessoa tem o seu ritmo.'], ['Durma bem', 'Sono também é cuidado.'], ['Amanhã', 'A rotina volta com calma.']], null, 'Um Natal tranquilo para você.'],
  ['2026-12-26', 'voltar-rotina', 'Como voltar depois das festas', [['Retome o horário', 'Volte nos dias que já eram seus.'], ['Mesma carga', 'Se pesar, reduza um pouco. Tudo bem.'], ['Água', 'Distribua ao longo do dia.'], ['Sono', 'Recupere o horário de dormir aos poucos.']], 'treino', 'Seu treino do dia está no app.'],
  ['2026-12-27', 'correr-calor', 'Corrida no calor', [['Horário', 'Manhã cedo ou fim da tarde.'], ['Ritmo', 'Mais lento que o normal é esperado.'], ['Proteção', 'Boné, protetor solar e roupa leve.'], ['Pare', 'Tontura, náusea ou dor de cabeça: pare e peça ajuda.']], 'run-inicio', 'Grave sua corrida no EAFIT Run.'],
  ['2026-12-28', 'medir-evolucao', '4 sinais de evolução', [['Carga', 'O mesmo exercício com mais peso.'], ['Repetições', 'O mesmo peso, mais vezes, com boa técnica.'], ['Constância', 'Mais semanas treinando do que paradas.'], ['Disposição', 'Tarefas do dia ficando mais fáceis.']], 'evolucao', 'Veja a sua evolução no app.'],
  ['2026-12-29', 'metas-2027', 'Metas que duram', [['Específica', '“Treinar 3 vezes por semana” é melhor que “treinar mais”.'], ['Possível', 'Comece pelo que cabe na sua semana de hoje.'], ['Com data', 'Revise no fim de cada mês.'], ['Flexível', 'Falhou um dia? Siga no próximo.']], 'historico', 'Acompanhe cada treino no app.'],
  ['2026-12-30', 'retrospectiva', 'Antes de virar o ano', [['O que deu certo?', 'Um horário, um exercício, uma companhia.'], ['O que atrapalhou?', 'Anote sem se culpar.'], ['Do que se orgulha?', 'Vale qualquer avanço, grande ou pequeno.'], ['O que manter?', 'Leve uma coisa boa para 2027.']], 'historico', 'Reveja seus treinos no app.'],
  ['2026-12-31', 'feliz-2027', 'Feliz 2027', [['Um passo', 'Ninguém muda tudo em um dia.'], ['Depois outro', 'Constância vale mais que pressa.'], ['Companhia', 'Chame alguém para treinar com você.'], ['Saúde', 'É o que desejamos para o seu ano.']], 'run-desafios', 'Comece o ano em movimento.'],
  ['2027-01-01', 'primeiro-treino', 'Primeiro treino do ano', [['Poucos exercícios', 'De 4 a 6 já fazem um bom começo.'], ['Carga leve', 'Termine sentindo que dava para fazer mais.'], ['Técnica', 'Peça ajuda se tiver dúvida no movimento.'], ['Marque o próximo', 'Saia sabendo o dia em que volta.']], 'ao-vivo', 'Registre cada série no app.'],
  ['2027-01-02', 'detox-mito', 'Detox pós-festas?', [['Mito', 'Suco não “limpa” o corpo.'], ['Quem cuida disso', 'Fígado e rins fazem esse trabalho.'], ['O que ajuda', 'Água, comida de verdade e sono.'], ['Atenção', 'Dieta muito restritiva só com orientação profissional.']], 'nutricao-diario', 'Anote suas refeições no app.'],
];

const TAGS = '#treino #academia #corrida #saude #EAFIT';

// ---------- HTML comum ----------
const css = (w, h) => `
@font-face{font-family:'InterL';font-weight:100 900;src:url(inter.woff2)}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${w}px;height:${h}px;overflow:hidden;background:#0e0e12;color:#fff;font-family:'InterL',sans-serif}
.glow{position:absolute;width:1500px;height:1500px;right:-650px;top:-650px;background:radial-gradient(circle,rgba(249,115,22,.38),transparent 65%)}
.kicker{color:#f97316;font-weight:800;font-size:40px;letter-spacing:5px;text-transform:uppercase}
h1{font-weight:800;line-height:1.08;letter-spacing:-2px}
.logo{border-radius:48px;width:220px;height:220px}
.card{width:100%;background:#1c1c22;border:3px solid #34343d;border-radius:34px;padding:42px 46px;font-size:48px;font-weight:800;line-height:1.25;text-align:left}
.card b{color:#f97316;margin-right:24px}
.phone{border:14px solid #2c2c33;border-radius:64px;overflow:hidden;background:#fff;box-shadow:0 0 90px rgba(249,115,22,.4)}
.phone img{display:block;width:100%}
.site{color:#f97316;font-weight:800;font-size:44px}
.pill{background:#f97316;color:#0e0e12;border-radius:99px;padding:36px 90px;font-size:44px;font-weight:800}`;

function assets(dir, print) {
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(FONTS, 'inter', 'files', 'inter-latin-wght-normal.woff2'), join(dir, 'inter.woff2'));
  copyFileSync(join(root, 'app-react', 'public', 'icon-512.png'), join(dir, 'logo.png'));
  copyFileSync(join(root, 'app-react', 'src', 'assets', 'app-icon.webp'), join(dir, 'plain.webp')); // sem gorro, depois do Natal
  copyFileSync(join(HF, 'node_modules', 'gsap', 'dist', 'gsap.min.js'), join(dir, 'gsap.min.js'));
  if (print) copyFileSync(join(PRINTS, `${print}.webp`), join(dir, 'print.webp'));
}

// ---------- Feed ----------
async function carousel(page, [date, slug, cover, slides, print, cta]) {
  const dir = join(WORK, `feed-${slug}`);
  assets(dir, print);
  const bodies = [
    `<div class="kicker">EAFIT App</div><h1 style="font-size:124px">${cover}</h1><p>Deslize →</p>`,
    ...slides.map(([head, body], i) => `<div class="num">${i + 1}</div><h1 style="font-size:84px">${head}</h1><p>${body}</p>`),
    print
      ? `<h1 style="font-size:62px;text-align:center">${cta}</h1><div class="phone" style="width:400px;align-self:center"><img src="print.webp"></div>`
      : `<div style="display:flex;flex-direction:column;align-items:center;gap:60px;text-align:center"><img class="logo" src="logo.png"><h1 style="font-size:84px">${cta}</h1></div>`,
  ];
  const out = join(root, 'marketing', 'feed', `${date}_${slug}`);
  mkdirSync(out, { recursive: true });
  for (const [i, body] of bodies.entries()) {
    writeFileSync(join(dir, `${i}.html`), `<!doctype html><meta charset="utf-8"><style>${css(1080, 1350)}
main{position:relative;height:1350px;padding:80px 90px 150px;display:flex;flex-direction:column;justify-content:center;gap:44px}
p{font-size:54px;line-height:1.4;color:#d4d4d8;font-weight:500}.num{color:#f97316;font-weight:800;font-size:210px;line-height:1}
footer{position:absolute;bottom:50px;left:0;right:0;text-align:center}</style>
<div class="glow"></div><main>${body}</main><footer class="site">eafit.com.br</footer>`);
    await page.goto(`file:///${join(dir, `${i}.html`).replace(/\\/g, '/')}`);
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => [...document.querySelector('main').children].some(el => el.getBoundingClientRect().bottom > 1240 || el.getBoundingClientRect().top < 20));
    if (overflow) console.warn('estourou', slug, i + 1);
    await page.screenshot({ path: join(out, `${i + 1}.jpg`), type: 'jpeg', quality: 90 });
  }
  console.log('ok', out);
}

function captions() {
  const lines = ['# Legendas de 21/12 a 02/01', '', '## Reels', ''];
  for (const r of REELS) lines.push(`### ${r.date} — ${r.slug}`, '', `${r.hook}`, `${r.items.join(' · ')}.`, ...(r.quiet ? [`${r.end}! 🎄`] : ['👉 Link na bio']), '', TAGS, '');
  lines.push('## Feed (carrosséis)', '');
  for (const [date, slug, cover, , print] of FEED) lines.push(`### ${date} — ${slug}`, '', cover, ...(print ? ['Salve este post e mande para quem treina com você.', '👉 Link na bio'] : ['Da equipe EAFIT, um ótimo Natal. 🎄']), '', TAGS, '');
  writeFileSync(join(root, 'marketing', 'legendas-virada-ano.md'), lines.join('\n'));
}

async function main() {
  const only = process.env.ONLY;
  captions();
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
  for (const item of FEED) if (!only || only === item[1]) await carousel(page, item);
  await browser.close();
}

main();
