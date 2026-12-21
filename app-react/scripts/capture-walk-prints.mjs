// Prints reais do EAFIT Walk para o marketing (tema claro, tela sem escurecer).
// Roda o app de verdade (build de e2e) no Chromium, com o Supabase falso de e2e/support
// (nada vai ao banco real), uma conta fictícia no módulo Walk e caminhadas de exemplo.
//
//   cd app-react
//   node scripts/build-e2e.mjs                    (uma vez, ou depois de mexer no app)
//   node scripts/capture-walk-prints.mjs          (grava em public/landing/img/app/walk-*.webp)
//
// Tamanho igual ao dos prints do Run (580x1255): viewport 387x837 em escala 1,5.
import { chromium } from '@playwright/test';
import { createCanvas, loadImage } from '../../app-admin/node_modules/@napi-rs/canvas/index.js';
import { writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FakeSupabase, SESSION_KEY, makeSession } from '../e2e/support/fakeSupabase.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const OUT = process.env.OUT || join(root, 'public', 'landing', 'img', 'app');
const PORT = 4181;
const BASE = `http://localhost:${PORT}`;

// "Hoje" fixo, numa sexta no meio do mês: a semana e o mês dos prints saem cheios.
const NOW = new Date('2027-01-22T18:00:00-03:00');

const USER = {
  id: 'user-walk-demo',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'ana@eafit.test',
  app_metadata: { provider: 'email' },
  user_metadata: {
    nome: 'Ana', apelido: 'Ana', peso: 64, altura: 165, idade: 34, sexo: 'F', objetivo: 'Saúde', nivel: 'Iniciante',
    esporte: 'caminhada', termsAcceptedAt: '2026-06-01T12:00:00Z', parqSkippedAt: NOW.toISOString(),
  },
  created_at: '2026-01-01T00:00:00Z',
};

const pad = n => String(n).padStart(2, '0');
const day = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ago = n => { const d = new Date(NOW); d.setDate(d.getDate() - n); return d; };

// [dias atrás, minutos, km, passos]: hoje com a meta batida e uma sequência de dias seguidos.
const WALKS = [
  [0, 62, 6.3, 8600], [1, 52, 5.6, 7700], [2, 48, 4.9, 6700], [3, 61, 6.4, 8800], [4, 45, 4.6, 6300],
  [5, 58, 6.0, 8200], [6, 70, 7.1, 9700], [7, 47, 4.8, 6600], [8, 66, 6.8, 9300], [9, 55, 5.7, 7800],
  [10, 49, 5.0, 6900], [11, 74, 7.4, 10100], [12, 51, 5.2, 7100], [13, 63, 6.5, 8900], [14, 46, 4.7, 6400],
  [16, 59, 6.0, 8200], [17, 53, 5.4, 7400], [19, 64, 6.6, 9000], [20, 47, 4.8, 6500], [21, 60, 6.2, 8500],
];

class WalkFake extends FakeSupabase {
  rpc(name) {
    const today = day(NOW);
    const end = day(ago(-9));
    const data = {
      is_trainer: false,
      my_friends: [],
      my_messages: [],
      my_trainer_goals: [],
      my_ambassador_summary: null,
      current_legal_date: '2026-01-01',
      my_account_deactivated: false,
      my_experiments: [],
      walk_friends_week: [
        { ww_name: 'Carlos', ww_is_me: false, ww_steps: 52300, ww_minutes: 410 },
        { ww_name: 'Ana', ww_is_me: true, ww_steps: 48900, ww_minutes: 372 },
        { ww_name: 'Mariana', ww_is_me: false, ww_steps: 44100, ww_minutes: 341 },
        { ww_name: 'Rafael', ww_is_me: false, ww_steps: 29800, ww_minutes: 236 },
      ],
      my_walk_challenges: [
        { wch_id: 'c1', wch_title: 'Desafio de janeiro: 150 mil passos', wch_description: 'Chegue a 150 mil passos até o fim do mês.', wch_metric: 'steps', wch_goal: 150000, wch_start: day(ago(21)), wch_end: end, wch_members: 128, wch_joined: true, wch_value: 98400, wch_rank: 14 },
        { wch_id: 'c2', wch_title: '30 caminhadas em 30 dias', wch_description: 'Uma caminhada por dia.', wch_metric: 'walks', wch_goal: 30, wch_start: today, wch_end: day(ago(-29)), wch_members: 86, wch_joined: false, wch_value: null, wch_rank: null },
      ],
    };
    if (name in data) return { status: 200, body: data[name] };
    return super.rpc(name);
  }
}

// Imagem do site: WebP no tamanho dos prints do Run (580x1255).
async function save(page, name) {
  const img = await loadImage(await page.screenshot());
  const canvas = createCanvas(580, 1255);
  canvas.getContext('2d').drawImage(img, 0, 0, 580, 1255);
  writeFileSync(join(OUT, `${name}.webp`), await canvas.encode('webp', 82));
}

async function startServer() {
  const child = spawn('npx', ['vite', 'preview', '--outDir', 'dist-e2e', '--port', String(PORT), '--strictPort'], { cwd: root, shell: true, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/app/`)).ok) return child; } catch { /* ainda subindo */ }
    await new Promise(r => setTimeout(r, 500));
  }
  child.kill();
  throw new Error('servidor de preview não subiu (rode node scripts/build-e2e.mjs antes)');
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 387, height: 837 }, deviceScaleFactor: 1.5, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
      isMobile: true, hasTouch: true, colorScheme: 'light', permissions: ['geolocation'], geolocation: { latitude: -23.5629, longitude: -46.6544 },
    });
    const fake = new WalkFake({ user: USER });
    fake.seedPlan({ exercises: [{ nome: 'Supino Reto', series: '3', reps: '8-10', descanso: '60s' }] }); // o app busca o plano da conta; sem ele mostra erro
    Object.assign(fake.rows('workout_plans')[0], { start_date: day(ago(3)), end_date: day(ago(-60)) });
    fake.seed('app_settings', [{ key: 'modules', value: { enabled: ['caminhada'] } }]);
    fake.seed('walks', WALKS.map(([n, min, km, steps], i) => ({
      id: `w${i}`, user_id: USER.id, client_id: `c${i}`, walk_date: day(ago(n)), duration_s: min * 60, distance_m: Math.round(km * 1000),
      steps, notes: null, source: 'live', visibility: 'amigos', created_at: ago(n).toISOString(),
      route: [],
    })));
    await fake.install(context);
    await context.addInitScript(([key, session, userId, today]) => {
      try {
        localStorage.setItem(key, JSON.stringify(session));
        localStorage.setItem('theme', 'light');
        sessionStorage.setItem('eafit_install_skipped', '1');
        localStorage.setItem(`eafit_tutorial_done:aluno:${userId}`, '1');
        localStorage.setItem(`eafit_checkin_skip:${userId}`, today);
      } catch { /* sem storage */ }
    }, [SESSION_KEY, makeSession(USER), USER.id, day(NOW)]);

    // GPS falso e estável (o Chromium sem aparelho não entrega posição): sinal bom, sem aviso na tela.
    await context.addInitScript(() => {
      const fix = () => ({ coords: { latitude: -23.5629, longitude: -46.6544, accuracy: 6, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() });
      const geo = {
        getCurrentPosition: ok => setTimeout(() => ok(fix()), 50),
        watchPosition: ok => { const id = setInterval(() => ok(fix()), 1000); setTimeout(() => ok(fix()), 50); return id; },
        clearWatch: id => clearInterval(id),
      };
      Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(NOW);
    await page.goto(`${BASE}/app/`);
    await page.waitForSelector('.walk-hero', { timeout: 20000 });

    const shots = [
      ['walk-inicio', null],
      ['walk-caminhar', 'Caminhar'],
      ['walk-desafios', 'Desafios'],
      ['walk-voce', 'Você'],
    ];
    for (const [name, tab] of shots) {
      if (tab) await page.getByRole('button', { name: tab, exact: true }).or(page.getByRole('link', { name: tab, exact: true })).first().click();
      await page.waitForTimeout(1200);
      await save(page, name);
      console.log('ok', name);
    }
    // Caminhada ao vivo: 23 min, 1,94 km e 2.640 passos (estado salvo no aparelho, como após recarregar o app).
    const t0 = NOW.getTime() - 23 * 60000;
    await page.evaluate(t => {
      localStorage.setItem('eafit_live_walk', JSON.stringify({
        id: 'w-demo', startedAt: t, activeMs: 0, segmentStart: t, meters: 1940, kmMarks: [], sample: { meters: 1940, elapsedMs: 23 * 60000 },
        gps: true, session: null, updatedAt: t + 23 * 60000, route: [], routeBreak: false, kind: 'walk', steps: 2640, stepMs: 23 * 60000,
      }));
    }, t0);
    await page.goto(`${BASE}/app/`);
    await page.waitForSelector('.walk-live', { timeout: 20000 });
    await page.waitForTimeout(2500);
    await save(page, 'walk-ao-vivo');
    console.log('ok walk-ao-vivo');
    if (fake.unhandled.length) console.log('rotas que o falso não conhece:', [...new Set(fake.unhandled)].join(', '));
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch(err => { console.error(err); process.exit(1); });
