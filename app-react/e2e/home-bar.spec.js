// "Tenho barra fixa em casa": aparece só com o local "casa", é gravada no perfil
// pelo cadastro e relida (e desmarcada) em "Meu treino", inclusive após recarregar.
import { test, expect } from '@playwright/test';
import { FakeSupabase, SESSION_KEY, makeSession } from './support/fakeSupabase.js';

const NEW_USER = {
  id: 'user-bar',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'barra@eafit.test',
  app_metadata: { provider: 'email' },
  user_metadata: { termsAcceptedAt: '2026-06-01T12:00:00Z', parqSkippedAt: new Date().toISOString() },
  created_at: new Date().toISOString(),
};

async function setup(context, { lang, theme }) {
  const user = structuredClone(NEW_USER);
  user.email_confirmed_at = user.created_at;
  const fake = new FakeSupabase({ user });
  const original = fake.rpc.bind(fake);
  fake.rpc = name => {
    if (name !== 'create_workout_plan') return original(name);
    fake.seedPlan({ exercises: [{ nome: 'Flexão de Braço', series: '3', reps: '8-10', descanso: '60s' }] });
    return { status: 200, body: 'plan-1' };
  };
  await fake.install(context);
  await context.addInitScript(([key, sess, userId, l, th]) => {
    try {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(sess));
      localStorage.setItem('app_lang', l);
      localStorage.setItem('theme', th);
      localStorage.setItem('eafit_known_user', '1');
      sessionStorage.setItem('eafit_install_skipped', '1');
      localStorage.setItem(`eafit_tutorial_done:aluno:${userId}`, '1');
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem(`eafit_checkin_skip:${userId}`, today);
    } catch { /* sem storage */ }
  }, [SESSION_KEY, makeSession(user), user.id, lang, theme]);
  return fake;
}

const TEXT = {
  pt: { next: 'Próximo passo', name: 'Como podemos te chamar?', sex: 'Sexo biológico', age: 'Idade', weight: 'Peso (kg)', height: 'Altura (cm)', level: 'Nível de experiência', go: 'Gerar meu treino', bar: 'Tenho barra fixa em casa' },
  en: { next: 'Next step', name: 'What should we call you?', sex: 'Biological sex', age: 'Age', weight: 'Weight (kg)', height: 'Height (cm)', level: 'Experience level', go: 'Generate my workout', bar: 'I have a pull-up bar at home' },
};

for (const [lang, theme] of [['pt', 'dark'], ['en', 'light']]) {
  test(`barra em casa no cadastro (${lang}, ${theme}, 320px)`, async ({ page, context }, info) => {
    const fake = await setup(context, { lang, theme });
    const tx = TEXT[lang];
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/app/');
    const next = page.locator('form button[type="submit"]');

    await page.locator('#onbNome, input[autocomplete="given-name"], form input').first().fill('Ana');
    await next.click();
    await page.getByLabel(tx.sex).selectOption('F');
    await page.getByLabel(tx.age).fill('28');
    await page.getByLabel(tx.weight).fill('62');
    await page.getByLabel(tx.height).fill('165');
    await next.click();

    await expect(page.getByLabel(tx.bar)).toHaveCount(0); // academia: não aparece
    await page.locator('#onbLocal').selectOption('casa');
    const bar = page.getByLabel(tx.bar);
    await expect(bar).not.toBeChecked();
    await bar.check();
    await bar.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('barra.png') });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    await page.getByLabel(tx.level).selectOption('iniciante');
    await next.click();
    await expect.poll(() => fake.user.user_metadata.temBarra).toBe(true);
    expect(fake.user.user_metadata.local).toBe('casa');
  });
}

test('barra em casa em "Meu treino": relida do perfil, desmarcar grava false e persiste', async ({ page, context }) => {
  const fake = await setup(context, { lang: 'pt', theme: 'light' });
  Object.assign(fake.user.user_metadata, { nome: 'Ana', peso: 62, altura: 165, idade: 28, sexo: 'F', local: 'casa', nivel: 'iniciante', meta: 'massa', temBarra: true, esporte: 'musculacao' });
  fake.seedPlan({ exercises: [{ nome: 'Flexão de Braço', series: '3', reps: '8-10', descanso: '60s' }] });

  const openTraining = async () => {
    await page.locator('.bottom-nav').getByText('Mais', { exact: true }).click();
    await page.getByRole('menuitem', { name: 'Perfil' }).click();
    await page.locator('section.page.active').getByText('Meu treino', { exact: true }).click();
  };
  await page.goto('/app/');
  await openTraining();
  const bar = page.getByLabel('Tenho barra fixa em casa');
  await expect(bar).toBeChecked();
  await bar.uncheck();
  await page.getByRole('button', { name: 'Salvar treino' }).click();
  await expect.poll(() => fake.user.user_metadata.temBarra).toBe(false);

  await page.reload();
  await openTraining();
  await expect(bar).not.toBeChecked();
});
