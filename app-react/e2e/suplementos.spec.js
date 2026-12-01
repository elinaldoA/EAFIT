// Tela dedicada de suplementos e medicamentos, aberta pelo menu "Mais".
import { test, expect } from './support/fixtures.js';

test('abre pelo menu Mais e sai da tela de Nutrição', async ({ page, fake }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/');
  await page.locator('.bottom-nav .nav-item').last().click();
  await page.locator('.nav-more__item', { hasText: 'Suplementos' }).click();
  await expect(page.locator('#page-suplementos')).toBeVisible();
  await expect(page).toHaveURL(/#suplementos/);
  await expect(page.locator('#page-suplementos .dash-card__title').first()).toContainText('Suplementos e medicamentos');
  await page.screenshot({ path: 'test-results/resp/suplementos-390.png' });
  // A Nutrição não repete mais o cartão.
  await page.locator('.bottom-nav .nav-item', { hasText: 'Nutrição' }).click();
  await expect(page.locator('#page-nutricao')).toBeVisible();
  await expect(page.locator('#page-nutricao .dash-card__title', { hasText: 'Suplementos e medicamentos' })).toHaveCount(0);
});

for (const [w, h] of [[320, 568], [768, 1024]]) {
  test(`suplementos em ${w}x${h} sem estouro horizontal`, async ({ page, fake }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/app/#suplementos');
    await expect(page.locator('#page-suplementos')).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/resp/suplementos-${w}.png` });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(0);
  });
}

test('"Cadastrar meu tratamento" fica depois de todos os textos do cartão', async ({ page, fake }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/#suplementos');
  const btn = page.getByRole('button', { name: 'Cadastrar meu tratamento' });
  await expect(btn).toBeVisible();
  const btnTop = (await btn.boundingBox()).y;
  for (const re of [/Use se você aplica Mounjaro/, /O app só registra e lembra/, /Para receber o lembrete no horário/]) {
    const p = page.getByText(re);
    if (await p.count()) expect((await p.boundingBox()).y, String(re)).toBeLessThan(btnTop);
  }
  await page.screenshot({ path: 'test-results/resp/suplementos-botao.png' });
});

test('o toque na notificação (?push=suplementos) abre direto a tela de Suplementos', async ({ page, fake }) => {
  await page.goto('/app/?push=suplementos');
  await expect(page.locator('#page-suplementos')).toBeVisible();
  await expect(page).toHaveURL(/#suplementos/);
});
