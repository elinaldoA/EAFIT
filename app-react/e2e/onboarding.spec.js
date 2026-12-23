// Cadastro e onboarding no navegador real: login de conta nova (sem perfil),
// os passos do onboarding, validação dos campos e falha de rede no envio final.
import { test, expect } from '@playwright/test';
import { FakeSupabase, SESSION_KEY, makeSession } from './support/fakeSupabase.js';

const NEW_USER = {
  id: 'user-new',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'nova@eafit.test',
  app_metadata: { provider: 'email' },
  // Conta recém-criada: sem peso (é o que manda o app para o onboarding). Termos aceitos
  // e questionário de saúde pulado hoje, para nada ficar na frente do cadastro.
  user_metadata: { termsAcceptedAt: '2026-06-01T12:00:00Z', parqSkippedAt: new Date().toISOString() },
  created_at: new Date().toISOString(), // conta nova: é o que habilita o cartão de boas-vindas
};

// Supabase falso para conta nova. `modules`: módulos liberados no painel (app_settings).
async function setup(context, { modules = [], session = true, metadata = {} } = {}) {
  const user = structuredClone(NEW_USER);
  Object.assign(user.user_metadata, metadata);
  user.email_confirmed_at = user.created_at;
  const fake = new FakeSupabase({ user });
  if (modules.length) fake.seed('app_settings', [{ key: 'modules', value: { enabled: modules } }]);
  // create_workout_plan: o falso grava o plano enviado, como a RPC do banco faria.
  const original = fake.rpc.bind(fake);
  fake.created = 0;
  fake.rpc = name => {
    if (name !== 'create_workout_plan') return original(name);
    fake.created += 1;
    fake.seedPlan({ exercises: [{ nome: 'Supino Reto', series: '3', reps: '8-10', descanso: '60s' }] });
    return { status: 200, body: 'plan-1' };
  };
  await fake.install(context);
  await context.addInitScript(([key, sess, userId, withSession]) => {
    try {
      if (withSession && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(sess));
      localStorage.setItem('eafit_known_user', '1'); // abre em "Entrar"
      sessionStorage.setItem('eafit_install_skipped', '1');
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem(`eafit_checkin_skip:${userId}`, today);
    } catch { /* sem storage */ }
  }, [SESSION_KEY, makeSession(user), NEW_USER.id, session]);
  return fake;
}

const next = page => page.getByRole('button', { name: 'Próximo passo' });
const step = (page, n, total) => expect(page.getByText(`Passo ${n} de ${total}`)).toBeVisible();

async function fillAbout(page, nome = 'Ana') {
  await page.getByLabel('Como podemos te chamar?').fill(nome);
}
async function fillBody(page) {
  await page.getByLabel('Sexo biológico').selectOption('F');
  await page.getByLabel('Idade').fill('28');
  await page.getByLabel('Peso (kg)').fill('62');
  await page.getByLabel('Altura (cm)').fill('165');
}

test('musculação: login de conta nova, 3 passos e cartão "Seu plano está pronto"', async ({ page, context }) => {
  const fake = await setup(context, { session: false });
  await page.goto('/app/');

  // Entrar com a conta recém-criada (sem perfil) cai no onboarding.
  await page.getByLabel('E-mail').fill(NEW_USER.email);
  await page.getByRole('textbox', { name: 'Senha' }).fill('senha-segura-1');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await step(page, 1, 3);
  await expect(page.getByRole('heading', { name: 'Sobre você' })).toBeVisible();
  await fillAbout(page);
  await next(page).click();

  await step(page, 2, 3);
  await expect(page.getByRole('heading', { name: 'Seu corpo' })).toBeVisible();
  await fillBody(page);
  await next(page).click();

  await step(page, 3, 3);
  await expect(page.getByRole('heading', { name: 'Seu treino' })).toBeVisible();
  await page.getByLabel('Nível de experiência').selectOption('iniciante');
  await page.getByRole('button', { name: 'Gerar meu treino' }).click();

  await expect(page.getByRole('dialog').getByText('Seu plano está pronto')).toBeVisible();
  expect(fake.created).toBe(1);
  expect(fake.user.user_metadata).toMatchObject({ nome: 'Ana', sexo: 'F', idade: 28, peso: 62, altura: 165, nivel: 'iniciante', esporte: 'musculacao' });
});

test('módulo sem plano de treino (corrida): passo opcional "Seu objetivo", sem gerar treino e cartão final de corrida', async ({ page, context }) => {
  const fake = await setup(context, { modules: ['corrida'] });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/app/');

  await expect(page.getByRole('radio', { name: /Corrida/ })).toBeVisible();
  await page.getByRole('radio', { name: /Corrida/ }).click();
  await step(page, 1, 3);
  await fillAbout(page);
  // Barra de ações fixa: o botão fica à vista mesmo com o formulário mais alto que a tela.
  await expect(next(page)).toBeInViewport();
  await next(page).click();

  await step(page, 2, 3);
  await expect(page.getByText(/Usamos sexo, idade e peso só para calcular/)).toBeVisible();
  await fillBody(page);
  await page.getByLabel('Nível de experiência').selectOption('intermediario');
  await expect(page.getByRole('button', { name: 'Gerar meu treino' })).toHaveCount(0);
  await expect(next(page)).toBeInViewport();
  await next(page).click();

  await step(page, 3, 3);
  await expect(page.getByRole('heading', { name: 'Seu objetivo' })).toBeVisible();
  await page.getByRole('button', { name: '5K' }).click();
  await expect(page.getByRole('button', { name: 'Começar', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Começar', exact: true }).click();

  await expect.poll(() => fake.user.user_metadata.esporte).toBe('corrida');
  expect(fake.user.user_metadata).toMatchObject({ peso: 62, nivel: 'intermediario', runGoal: '5k', runNivel: 'intermediario', weeklyGoal: '4' });
  expect(fake.created).toBe(0); // corrida não semeia plano de musculação
  await expect(page.getByLabel('Como podemos te chamar?')).toHaveCount(0); // saiu do onboarding
  // Cartão final do módulo: próximo passo é gravar a primeira corrida (não o texto de musculação).
  await expect(page.getByRole('dialog', { name: /Tudo pronto para correr/ })).toBeVisible();
  await expect(page.getByText('Seu plano está pronto')).toHaveCount(0);
});

test('erro de rede no passo final mostra aviso e deixa tentar de novo sem duplicar o plano', async ({ page, context }) => {
  const fake = await setup(context);
  await page.goto('/app/');
  await fillAbout(page);
  await next(page).click();
  await fillBody(page);
  await next(page).click();
  await page.getByLabel('Nível de experiência').selectOption('iniciante');

  fake.reachable = false;
  await page.getByRole('button', { name: 'Gerar meu treino' }).click();
  // Texto da mensagem está sendo ajustado (tarefa W3): aceita por role=alert + "tente".
  const alert = page.locator('form').getByRole('alert');
  await expect(alert).toContainText(/tente|conexão|internet/i);
  await expect(page.getByRole('button', { name: 'Gerar meu treino' })).toBeEnabled();
  expect(fake.created).toBe(0);

  fake.reachable = true;
  await page.getByRole('button', { name: 'Gerar meu treino' }).click();
  await expect(page.getByRole('dialog').getByText('Seu plano está pronto')).toBeVisible();
  expect(fake.created).toBe(1);
});

test('validação: campos obrigatórios e idade inválida bloqueiam o "Próximo passo"', async ({ page, context }) => {
  const fake = await setup(context);
  await page.goto('/app/');

  // Passo 1: nome vazio.
  await page.getByLabel('Como podemos te chamar?').fill('');
  await next(page).click();
  await step(page, 1, 3);
  await expect(page.getByText('Diga como podemos te chamar.')).toBeVisible();
  await expect(page.getByLabel('Como podemos te chamar?')).toBeFocused();
  await fillAbout(page);
  await next(page).click();

  // Passo 2: tudo vazio, depois idade fora da faixa.
  await step(page, 2, 3);
  await next(page).click();
  await step(page, 2, 3);
  await expect(page.getByText('Selecione o sexo biológico.')).toBeVisible();
  await expect(page.getByText('Informe uma idade válida (16–100).')).toBeVisible();
  await expect(page.getByText('Informe um peso entre 30 e 300 kg.')).toBeVisible();
  await expect(page.getByText('Informe a altura entre 100 e 250 cm.')).toBeVisible();

  await fillBody(page);
  await page.getByLabel('Idade').fill('10');
  await next(page).click();
  await step(page, 2, 3);
  await expect(page.getByText('O EAFIT é para quem tem 16 anos ou mais.')).toBeVisible();

  await page.getByLabel('Idade').fill('28');
  await next(page).click();
  await step(page, 3, 3);

  // Passo 3: sem nível não gera o treino.
  await page.getByRole('button', { name: 'Gerar meu treino' }).click();
  await expect(page.getByText('Escolha o seu nível de experiência.')).toBeVisible();
  expect(fake.created).toBe(0);
  expect(fake.user.user_metadata.peso).toBeUndefined();
});

test('link ?esporte=caminhada antes da abertura: aviso e cadastro em Musculação', async ({ page, context }) => {
  const fake = await setup(context);
  await page.goto('/app/?esporte=caminhada');

  await expect(page.getByText('A Caminhada abre em 01/01. Por enquanto, seu cadastro será em Musculação.')).toBeVisible();
  await step(page, 1, 3);
  await fillAbout(page);
  await next(page).click();
  await fillBody(page);
  await next(page).click();
  await page.getByLabel('Nível de experiência').selectOption('iniciante');
  await page.getByRole('button', { name: 'Gerar meu treino' }).click();

  await expect(page.getByRole('dialog').getByText('Seu plano está pronto')).toBeVisible();
  expect(fake.user.user_metadata.esporte).toBe('musculacao');
  // A preferência fica guardada para valer quando o módulo abrir.
  expect(await page.evaluate(() => localStorage.getItem('eafit_sport_pref'))).not.toBeNull();
});

test('cadastro com confirmação de e-mail: tela "Confira seu e-mail" com reenvio travado e saída para trocar o e-mail', async ({ page, context }) => {
  await setup(context, { session: false });
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click(); // "Ainda não tem conta? Criar conta"
  await page.getByLabel('E-mail').fill('ana@eafit.test');
  await page.getByRole('textbox', { name: 'Senha' }).fill('senha-segura-1');
  await page.locator('form').getByRole('button', { name: 'Criar conta', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Confira seu e-mail' })).toBeVisible();
  await expect(page.getByText('ana@eafit.test')).toBeVisible();
  await expect(page.getByRole('button', { name: /Reenviar link em \d+s/ })).toBeDisabled();

  await page.getByRole('button', { name: /Usar outro e-mail/ }).click();
  await expect(page.getByLabel('E-mail')).toHaveValue('ana@eafit.test');
});

test('rascunho: fechar o app no meio do cadastro e reabrir mantém as respostas e o passo', async ({ page, context }) => {
  await setup(context);
  await page.goto('/app/');
  await fillAbout(page, 'Bia');
  await next(page).click();
  await fillBody(page);
  await page.getByLabel('Peso (kg)').fill('63');

  await page.reload();
  await step(page, 2, 3);
  await expect(page.getByText('Retomamos suas respostas de onde você parou.')).toBeVisible();
  await expect(page.getByLabel('Peso (kg)')).toHaveValue('63');
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page.getByLabel('Como podemos te chamar?')).toHaveValue('Bia');

  // Concluir apaga o rascunho.
  await next(page).click();
  await next(page).click();
  await page.getByLabel('Nível de experiência').selectOption('iniciante');
  await page.getByRole('button', { name: 'Gerar meu treino' }).click();
  await expect(page.getByRole('dialog').getByText('Seu plano está pronto')).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('onb_draft_')))).toEqual([]);
});

test('cadastro: "Sou personal" grava só signupRole no metadado (sem nome nem CREF)', async ({ page, context }) => {
  await setup(context, { session: false });
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click();

  // Aluno é o padrão e tem alvo de 44px.
  await expect(page.getByRole('radio', { name: 'Sou aluno' })).toHaveAttribute('aria-checked', 'true');
  const box = await page.getByRole('radio', { name: 'Sou personal' }).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);

  await page.getByRole('radio', { name: 'Sou personal' }).click();
  await expect(page.getByText(/pede o acesso de personal com seu CREF/)).toBeVisible();
  await page.getByLabel('E-mail').fill('pro@eafit.test');
  await page.getByRole('textbox', { name: 'Senha' }).fill('senha-segura-1');
  const signup = page.waitForRequest(r => r.url().includes('/auth/v1/signup'));
  await page.locator('form').getByRole('button', { name: 'Criar conta', exact: true }).click();
  const data = (await signup).postDataJSON().data;
  expect(data.signupRole).toBe('trainer');
  expect(Object.keys(data)).not.toEqual(expect.arrayContaining(['nome', 'cref', 'personal']));
  await expect(page.getByRole('heading', { name: 'Confira seu e-mail' })).toBeVisible();
});

test('conta com signupRole=trainer: depois do onboarding abre o pedido de personal e "Agora não" limpa a chave', async ({ page, context }) => {
  const fake = await setup(context, { metadata: { signupRole: 'trainer', peso: 70, nome: 'Pro', esporte: 'musculacao' } });
  fake.seedPlan({ exercises: [{ nome: 'Supino Reto', series: '3', reps: '8-10', descanso: '60s' }] });
  await page.goto('/app/');

  const dialog = page.getByRole('dialog', { name: /Peça o acesso de personal/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('CREF', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Agora não' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => fake.user.user_metadata.signupRole).toBeNull();
});
