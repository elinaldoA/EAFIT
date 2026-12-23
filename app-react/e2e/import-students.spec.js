// Importação de alunos por planilha (Modo Personal) com as RPCs simuladas: nada vai a um servidor real.
import { test, expect, USER } from './support/fixtures.js';

const LIMITS = { max_rows: 200, daily: 100, open_max: 300, expires_days: 30, report_block: 3, consent_version: 'v1', remaining: 100 };
const PREVIEW = {
  limits: LIMITS,
  summary: { ok: 1, invalid_email: 1 },
  rows: [
    { line: 2, name: 'Ana Souza', email: 'ana@exemplo.test', status: 'ok' },
    { line: 3, name: 'Bia', email: null, status: 'invalid_email' },
  ],
};

test('personal: importa planilha, aceita o aviso e vê o resultado (360px)', async ({ page, fake, context }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const answers = {
    is_trainer: true, trainer_my_code: 'ABC123', trainer_roster: [],
    trainer_import_limits: LIMITS, trainer_import_preview: PREVIEW,
    trainer_import_confirm: { batch_id: 'b1', queued: 1, not_sent: 0, skipped: { invalid_email: 1 } },
    trainer_import_list: [],
  };
  const original = fake.rpc.bind(fake);
  fake.rpc = name => (name in answers ? { status: 200, body: answers[name] } : original(name));
  await context.addInitScript(id => { try { localStorage.setItem(`eafit_tutorial_done:trainer:${id}`, '1'); } catch { /* sem storage */ } }, USER.id);

  await page.goto('/app/');
  await page.locator('.bottom-nav').getByText('Alunos', { exact: true }).click();
  await page.getByRole('button', { name: /Importar alunos por planilha/ }).click();

  await page.getByLabel('Arquivo CSV de alunos').setInputFiles({
    name: 'alunos.csv', mimeType: 'text/csv',
    buffer: Buffer.from('Nome;E-mail\nAna Souza;ana@exemplo.test\nBia;bia@\n'),
  });
  await expect(page.getByText('1 de 2 prontos para convidar')).toBeVisible();

  const send = page.getByRole('button', { name: /Confirmar e enviar/ });
  await expect(send).toBeDisabled();
  await page.getByRole('checkbox').check();
  await send.click();
  await expect(page.getByText('1 convite entrou na fila de envio.')).toBeVisible();
  // Sem rolagem lateral no celular.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('descadastro de convite: só confirma depois do toque, sem login', async ({ page, fake, context }) => {
  expect(fake).toBeTruthy();
  const calls = [];
  await context.route('**/functions/v1/trainer-invite-optout', route => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}', headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto('/app/?convite-descadastro=tok.abc');
  await expect(page.getByRole('heading', { name: 'Convites de personal pelo EAFIT' })).toBeVisible();
  expect(calls).toHaveLength(0);
  await page.getByRole('button', { name: 'Não conheço este personal' }).click();
  await expect(page.getByText('Pronto, você não vai mais receber esses convites')).toBeVisible();
  expect(calls[0]).toEqual({ token: 'tok.abc', reason: 'unknown' });
});
