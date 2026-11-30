// EAFIT Arena no navegador real: o card na aba Evolução, o resgate de missão e a
// criação do herói. O servidor é o Supabase simulado (e2e/support); quem decide
// XP e nível é o banco de verdade, então aqui o `arena_my` responde o que o teste
// combinar e as chamadas gravadas são conferidas.
import { test, expect } from './support/fixtures.js';

const MISSION = {
  id: 'm-1', title: 'Treine 3 vezes na semana', period: 'weekly', module: 'gym', xp: 40,
  progress: [{ metric: 'workouts', have: 3, target: 3 }], done: true, claimed: false,
};

function arenaState(over = {}) {
  return {
    enabled: true, run_released: false, level: 2, level_from: 100, level_to: 250, xp: 175,
    streak: 3, best_streak: 5, today_xp: 20, daily_cap: 60, missions: [MISSION], ...over,
  };
}

// Liga as funções da Arena no Supabase simulado e guarda os argumentos de cada chamada.
function wireArena(page, fake, { state, hero = null }) {
  const calls = [];
  page.on('request', req => {
    const m = req.url().match(/\/rest\/v1\/rpc\/(arena_\w+)/);
    if (m && req.method() === 'POST') calls.push({ name: m[1], args: req.postDataJSON?.() ?? null });
  });
  let current = state;
  let savedHero = hero;
  const original = fake.rpc.bind(fake);
  fake.rpc = name => {
    if (name === 'arena_my') return { status: 200, body: current };
    if (name === 'arena_my_hero') return { status: 200, body: savedHero };
    if (name === 'arena_my_form') return { status: 200, body: null };
    if (name === 'arena_my_ranking') return { status: 200, body: { enabled: false } };
    if (name === 'arena_my_boss') return { status: 200, body: { enabled: false } };
    if (name === 'arena_my_teams') return { status: 200, body: { enabled: false } };
    if (name === 'arena_claim_mission') {
      // O servidor soma o XP da missão e marca como resgatada; subir de nível é com ele.
      current = {
        ...current, xp: current.xp + MISSION.xp, level: 3, level_from: 250, level_to: 450,
        missions: current.missions.map(x => (x.id === MISSION.id ? { ...x, claimed: true } : x)),
      };
      return { status: 200, body: { xp: MISSION.xp } };
    }
    if (name === 'arena_save_hero') {
      savedHero = { body: 3, skin: 2, hair_style: 1, hair_color: 1, outfit: 1 };
      return { status: 200, body: savedHero };
    }
    return original(name);
  };
  return calls;
}

async function openEvolucao(page) {
  await page.goto('/app/');
  await page.locator('.bottom-nav').getByText('Mais', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Evolução' }).click();
}

test('arena: o card mostra nível, XP, sequência e a missão pronta para resgatar', async ({ page, fake }) => {
  wireArena(page, fake, { state: arenaState() });
  await openEvolucao(page);

  const card = page.getByLabel('EAFIT Arena');
  await expect(card).toBeVisible();
  await expect(card.getByText('Nível 2').first()).toBeVisible();
  await expect(card.getByText('175 XP · faltam 75 para o nível 3')).toBeVisible();
  await expect(card.getByText('Hoje: 20/60 XP')).toBeVisible();
  await expect(card.getByText('Sequência de 3 dias')).toBeVisible();
  await expect(card.getByRole('progressbar', { name: 'Progresso para o próximo nível' })).toHaveAttribute('aria-valuenow', '50');

  await expect(card.getByText('Treine 3 vezes na semana')).toBeVisible();
  await expect(card.getByText('Semana · 3/3 treinos · +40 XP')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Resgatar' })).toBeEnabled();
});

test('arena: resgatar a missão soma o XP, sobe de nível e marca como resgatada', async ({ page, fake }) => {
  const calls = wireArena(page, fake, { state: arenaState() });
  await openEvolucao(page);

  const card = page.getByLabel('EAFIT Arena');
  await card.getByRole('button', { name: 'Resgatar' }).click();

  await expect.poll(() => calls.find(c => c.name === 'arena_claim_mission')?.args).toEqual({ p_mission: 'm-1' });
  await expect(page.getByText('🎉 Você chegou ao nível 3!')).toBeVisible();
  await expect(card.getByText('✅ Resgatada')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Resgatar' })).toHaveCount(0);
  await expect(card.getByText('215 XP · faltam 235 para o nível 4')).toBeVisible();
});

test('arena: missão ainda em andamento não pode ser resgatada', async ({ page, fake }) => {
  const calls = wireArena(page, fake, {
    state: arenaState({ missions: [{ ...MISSION, done: false, progress: [{ metric: 'workouts', have: 1, target: 3 }] }] }),
  });
  await openEvolucao(page);

  const card = page.getByLabel('EAFIT Arena');
  await expect(card.getByText('Semana · 1/3 treinos · +40 XP')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Resgatar' })).toBeDisabled();
  expect(calls.some(c => c.name === 'arena_claim_mission')).toBe(false);
});

test('arena: criar o herói escolhe o visual e grava pelo servidor', async ({ page, fake }) => {
  const calls = wireArena(page, fake, { state: arenaState() });
  await openEvolucao(page);

  const card = page.getByLabel('EAFIT Arena');
  await card.getByRole('button', { name: '✨ Criar herói' }).click();
  await expect(page.getByText('✨ Crie seu herói')).toBeVisible();

  await page.getByRole('button', { name: 'Forte' }).click();
  await expect(page.getByRole('button', { name: 'Forte' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Pele 2/ }).click();
  await page.getByRole('button', { name: 'Salvar herói' }).click();

  await expect.poll(() => calls.find(c => c.name === 'arena_save_hero')?.args)
    .toMatchObject({ p_body: 3, p_skin: 2 });
  await expect(page.getByText('✨ Herói salvo!')).toBeVisible();
  // Volta para o card, agora com o botão de editar.
  await expect(card.getByRole('button', { name: '✏️ Herói' })).toBeVisible();
});

test('arena: com a Arena desligada o card não aparece', async ({ page, fake }) => {
  wireArena(page, fake, { state: { enabled: false } });
  await openEvolucao(page);

  await expect(page.getByText('Visualização Anatômica').first()).toBeVisible();
  await expect(page.getByLabel('EAFIT Arena')).toHaveCount(0);
});
