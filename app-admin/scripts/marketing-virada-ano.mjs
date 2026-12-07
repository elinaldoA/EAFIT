// Reels (HyperFrames) e carrosséis do feed de 21/12/2026 a 02/01/2027, gravados em marketing/reels e
// marketing/feed. Telas reais do app no tema claro; música de marketing/music, alternada.
//
//   HF=<pasta com node_modules/hyperframes e gsap> EDGE_TTS=<edge-tts> node app-admin/scripts/marketing-virada-ano.mjs
//   ONLY=feed | reels | <slug>
//
// Nunca falar de preço; nada de "compensar" ou "queimar" a ceia; o Natal não vende nada.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { narratedWav, narration } from './marketing-reels-dezembro-voz.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HF = process.env.HF;
const WORK = join(HF, 'work');
const PRINTS = join(root, 'app-react', 'public', 'landing', 'img', 'app');
const FONTS = join(root, 'app-react', 'node_modules', '@fontsource-variable');
const { chromium } = createRequire(join(root, 'app-react', 'package.json'))('playwright');

// ---------- conteúdo ----------
// Reel: gancho, lista, tela do app e fecho. `say` são as 4 falas.
const REELS = [
  { date: '2026-12-21', slug: 'treino-curto', kicker: 'Semana de Natal', hook: 'Só tem 20 minutos?', head: 'Faça o essencial', items: ['Aqueça de verdade', 'Priorize os exercícios grandes', 'Deixe os extras para depois'], print: 'treino', screen: 'O treino do dia encurta', end: 'Curto também conta',
    say: ['Só tem vinte minutos?', 'Aqueça, priorize os exercícios grandes e deixe os extras para depois.', 'No É A Fit App, você enxuga o treino do dia quando o tempo aperta.', 'Treino curto também conta. Link na bio.'] },
  { date: '2026-12-22', slug: 'calor-agua', kicker: 'Verão', hook: 'Esperando a sede para beber água?', head: 'No calor', items: ['Beba antes do treino', 'Goles durante', 'Continue depois'], print: 'agua', screen: 'Um toque por copo', end: 'Água o dia todo',
    say: ['Esperando a sede para beber água?', 'No calor, beba antes, vá em goles durante o treino e continue depois.', 'No É A Fit App, cada copo é um toque, e você vê quanto falta.', 'Água o dia todo. Link na bio.'] },
  { date: '2026-12-23', slug: 'ceia-sem-culpa', kicker: 'Natal', hook: 'Culpa antes mesmo da ceia?', head: 'Vá leve', items: ['Coma o que você gosta', 'Sem pular refeições antes', 'No outro dia, rotina normal'], print: 'nutricao-diario', screen: 'Seu diário, sem julgamento', end: 'Aproveite a mesa',
    say: ['Culpa antes mesmo da ceia?', 'Coma o que você gosta, não pule refeições antes e, no outro dia, volte à rotina normal.', 'O diário do É A Fit App serve para acompanhar, não para julgar.', 'Aproveite a mesa. Link na bio.'] },
  { date: '2026-12-24', slug: 'vespera', kicker: 'Véspera de Natal', hook: 'Hoje o plano é estar junto', head: 'Se der vontade de se mexer', items: ['Uma caminhada em família', 'Brincar com as crianças', 'Ou só descansar'], print: 'historico', screen: 'O ano que você construiu', end: 'Feliz Natal', quiet: true,
    say: ['Hoje o plano é estar junto.', 'Se der vontade de se mexer, caminhe com a família ou brinque com as crianças. Descansar também vale.', 'Cada treino que você fez este ano continua aí, no É A Fit App.', 'Feliz Natal, da equipe É A Fit.'] },
  { date: '2026-12-25', slug: 'natal-descanso', kicker: 'Natal', hook: 'Descansar faz parte do treino', head: 'Hoje, aproveite', items: ['Durma sem pressa', 'Esteja com quem você gosta', 'O treino espera'], print: 'historico', screen: 'Seu histórico fica guardado', end: 'Boas festas', quiet: true,
    say: ['Descansar faz parte do treino.', 'Hoje, durma sem pressa e esteja com quem você gosta.', 'O seu histórico fica guardado no É A Fit App. O treino espera.', 'Boas festas, da equipe É A Fit.'] },
  { date: '2026-12-26', slug: 'volta-sem-pressa', kicker: 'Pós-Natal', hook: 'Voltou da ceia querendo treinar dobrado?', head: 'Volte normal', items: ['Mesma carga de sempre', 'Sem série extra por culpa', 'Água e sono em dia'], print: 'treino', screen: 'É só seguir a sua ficha', end: 'Rotina, não castigo',
    say: ['Voltou da ceia querendo treinar dobrado?', 'Volte normal: carga de sempre, sem série extra por culpa.', 'No É A Fit App, o treino do dia já está montado.', 'Rotina, não castigo. Link na bio.'] },
  { date: '2026-12-27', slug: 'corrida-no-calor', kicker: 'Corrida', hook: 'Correr no sol do meio-dia?', head: 'No verão', items: ['Manhã cedo ou fim da tarde', 'Ritmo mais leve', 'Boné, protetor e água'], print: 'run-inicio', screen: 'O clima aparece antes de sair', end: 'Escolha bem a hora',
    say: ['Correr no sol do meio-dia?', 'No verão, prefira a manhã cedo ou o fim da tarde, com ritmo mais leve, protetor e água.', 'O É A Fit Run mostra o clima antes de você sair.', 'Escolha bem a hora. Link na bio.'] },
  { date: '2026-12-28', slug: 'sem-balanca', kicker: 'Evolução', hook: 'A balança é a única medida?', head: 'Olhe também', items: ['A carga que subiu', 'As semanas que você treinou', 'Como a roupa veste'], print: 'evolucao', screen: 'Sua evolução em gráficos', end: 'Evoluir é mais que peso',
    say: ['A balança é a única medida?', 'Olhe também a carga que subiu, as semanas treinadas e como a roupa veste.', 'O É A Fit App mostra a sua evolução em gráficos.', 'Evoluir é mais que peso. Link na bio.'] },
  { date: '2026-12-29', slug: 'meta-pequena', kicker: '2027', hook: 'Meta de treinar todo dia?', head: 'Troque por', items: ['3 treinos por semana', 'Dias marcados', 'Revisão no fim do mês'], print: 'historico', screen: 'Veja o que foi feito', end: 'Meta que cabe, fica',
    say: ['Meta de treinar todo dia?', 'Troque por três treinos por semana, com dias marcados e uma revisão no fim do mês.', 'No histórico do É A Fit App, você vê o que foi feito.', 'Meta que cabe na vida fica. Link na bio.'] },
  { date: '2026-12-31', slug: 'ultimo-do-ano', kicker: '31 de dezembro', hook: 'Último treino do ano?', head: 'Pode ser simples', items: ['Uma corrida leve', 'Um treino curto', 'Ou um alongamento'], print: 'ao-vivo', screen: 'Registre e feche o ano', end: 'Feche do seu jeito',
    say: ['Último treino do ano?', 'Pode ser uma corrida leve, um treino curto ou um alongamento.', 'Registre no É A Fit App e feche o ano.', 'Feche do seu jeito. Link na bio.'] },
  { date: '2027-01-01', slug: 'comece-leve', kicker: 'Feliz 2027', hook: 'Primeiro dia: com tudo?', head: 'Comece leve', items: ['Menos carga do que você aguenta', 'Aprenda o movimento', 'Suba aos poucos'], print: 'ao-vivo', screen: 'Série por série', end: 'O ano é longo',
    say: ['Primeiro dia do ano: com tudo?', 'Comece leve, aprenda o movimento e suba a carga aos poucos.', 'No É A Fit App, você marca série por série.', 'O ano é longo. Link na bio.'] },
  { date: '2027-01-02', slug: 'primeiros-5k', kicker: 'Corrida', hook: 'Quer correr 5 km em 2027?', head: 'Para começar', items: ['Alterne trote e caminhada', '3 vezes por semana', 'Aumente devagar'], print: 'run-desafios', screen: 'Desafios para seguir firme', end: 'Um km de cada vez',
    say: ['Quer correr cinco quilômetros em dois mil e vinte e sete?', 'Alterne trote e caminhada, três vezes por semana, e aumente devagar.', 'O É A Fit Run tem desafios para você seguir firme.', 'Um quilômetro de cada vez. Link na bio.'] },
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

// ---------- Reels ----------
function composition(r, durations, total) {
  const starts = durations.map((_, i) => durations.slice(0, i).reduce((a, b) => a + b, 0));
  const scenes = [
    `<div class="kicker a">${r.kicker}</div><h1 class="a" style="font-size:118px">${r.hook}</h1>`,
    `<h1 class="a" style="font-size:80px">${r.head}</h1>${r.items.map((t, i) => `<div class="card a"><b>${i + 1}</b>${t}</div>`).join('')}`,
    `<div class="kicker a">${r.print.startsWith('run') ? 'EAFIT Run' : 'EAFIT App'}</div><h1 class="a" style="font-size:66px">${r.screen}</h1><div class="phone a" style="width:560px"><img src="print.webp"></div>`,
    `<img class="logo a" src="${r.date < '2026-12-26' ? 'logo.png' : 'plain.webp'}"><h1 class="a" style="font-size:100px">${r.end}</h1>${r.quiet ? '<div class="site a">EAFIT App</div>' : '<div class="pill a">LINK NA BIO</div><div class="site a">eafit.com.br</div>'}`,
  ];
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${css(1080, 1920)}
.scene{position:absolute;inset:0;padding:230px 90px 260px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:46px;text-align:center;background:#0e0e12}
</style><script src="gsap.min.js"></script></head><body>
<div id="root" data-composition-id="reel" data-start="0" data-duration="${total}" data-width="1080" data-height="1920" style="position:relative;width:1080px;height:1920px">
${scenes.map((s, i) => `<section id="s${i}" class="clip scene" data-start="${starts[i].toFixed(3)}" data-duration="${(i < 3 ? starts[i + 1] - starts[i] : total - starts[i]).toFixed(3)}" data-track-index="${i}"><div class="glow" data-layout-ignore></div>${s}</section>`).join('\n')}
</div><script>
window.__timelines = {};
const tl = gsap.timeline({ paused: true });
${JSON.stringify(starts.map(s => +s.toFixed(3)))}.forEach((at, i) => {
  if (i) tl.from('#s' + i, { xPercent: 12, opacity: 0, duration: 0.3, ease: 'power2.out' }, at);
  tl.from('#s' + i + ' .a', { y: 70, opacity: 0, duration: 0.55, stagger: 0.22, ease: 'power3.out' }, at + 0.08);
  tl.fromTo('#s' + i + ' .glow', { scale: 0.85 }, { scale: 1.15, duration: 3, ease: 'sine.inOut' }, at);
});
window.__timelines.reel = tl;
</script></body></html>`;
}

const run = (cmd, args, opts) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], ...opts });

function reel(r, i) {
  const dir = join(WORK, r.slug);
  assets(dir, r.print);
  const voice = narration(`virada-${r.slug}`, [2.4, 4.2, 3.4, 3], r.say.map(line => [[0.15, line]]));
  writeFileSync(join(dir, 'index.html'), composition(r, voice.durations, voice.total));
  const silent = join(dir, 'video.mp4');
  run(process.execPath, [join(HF, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs'), 'render', dir, '--output', silent, '--workers', '1', '--quiet']);
  // Faixa e trecho diferentes em Reels seguidos.
  const song = { song: join(root, 'marketing', 'music', `song00${(i % 6) + 1}.mp3`), start: 6 + (i % 5) * 7 };
  const out = join(root, 'marketing', 'reels', `${r.date}_${r.slug}.mp4`);
  run('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, '-i', narratedWav(`virada-${r.slug}`, voice, song),
    '-map', '0:v', '-map', '1:a', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-t', String(voice.total), '-movflags', '+faststart', out]);
  console.log('ok', out, voice.total, 's');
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
  mkdirSync(join(root, 'marketing', 'reels'), { recursive: true });
  captions();
  if (only !== 'reels') {
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
    for (const item of FEED) if (!only || only === 'feed' || only === item[1]) await carousel(page, item);
    await browser.close();
  }
  if (only !== 'feed') REELS.forEach((r, i) => { if (!only || only === 'reels' || only === r.slug) reel(r, i); });
}

main();
