// Varredura de responsividade: percorre as abas e o treino ao vivo em várias
// larguras, tira capturas (test-results/resp/) e mede fontes < 12px, alvos de
// toque < 44px e estouro horizontal. Relatório em test-results/resp/report.json.
import fs from 'node:fs';
import { test, expect } from './support/fixtures.js';

const SIZES = [
  { name: '320x568', width: 320, height: 568 },
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '844x390-landscape', width: 844, height: 390 },
];
const OUT = 'test-results/resp';
fs.mkdirSync(OUT, { recursive: true });
const report = [];

async function audit(page) {
  return page.evaluate(() => {
    const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight; };
    const sel = el => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
    const smallFonts = new Map(); const smallTargets = new Map(); const clipped = new Map();
    for (const el of document.querySelectorAll('body *')) {
      if (!vis(el)) continue;
      const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (hasText && el.closest('svg') === null) {
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 11.99) smallFonts.set(sel(el), fs);
      }
      if (el.matches('button, a[href], [role="button"], [role="tab"], select, input:not([type=hidden]), summary')) {
        const r = el.getBoundingClientRect();
        // o alvo efetivo inclui o ::after que amplia o toque
        const a = getComputedStyle(el, '::after');
        const aw = a.content !== 'none' && a.position === 'absolute' ? parseFloat(a.width) || 0 : 0;
        const ah = a.content !== 'none' && a.position === 'absolute' ? parseFloat(a.height) || 0 : 0;
        const w = Math.max(r.width, aw), h = Math.max(r.height, ah);
        if (w < 43.5 || h < 43.5) smallTargets.set(sel(el), `${Math.round(r.width)}x${Math.round(r.height)} (alvo ${Math.round(w)}x${Math.round(h)})`);
      }
      const r = el.getBoundingClientRect();
      if (r.right > innerWidth + 1 && !el.closest('[style*="overflow"], .week-strip, .seg')) clipped.set(sel(el), Math.round(r.right - innerWidth));
    }
    return {
      docOverflow: document.documentElement.scrollWidth - innerWidth,
      smallFonts: Object.fromEntries(smallFonts),
      smallTargets: Object.fromEntries(smallTargets),
      overflowRight: Object.fromEntries(clipped),
    };
  });
}

for (const size of SIZES) {
  test(`responsivo ${size.name}`, async ({ page, fake }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto('/app/');
    await expect(page.locator('.bottom-nav')).toBeVisible();

    const screens = [];
    const items = page.locator('.bottom-nav .nav-item');
    const n = await items.count();
    for (let i = 0; i < n; i++) {
      await items.nth(i).click();
      await page.waitForTimeout(500);
      screens.push(`aba${i}`);
      await page.screenshot({ path: `${OUT}/${size.name}-aba${i}.png` });
      report.push({ size: size.name, screen: `aba${i}`, label: (await items.nth(i).innerText()).trim(), ...(await audit(page)) });
    }
    // Menu "Mais"
    const more = page.locator('.bottom-nav .nav-item').last();
    await more.click(); await page.waitForTimeout(300);
    if (await page.locator('.nav-more').count()) {
      await page.screenshot({ path: `${OUT}/${size.name}-mais.png` });
      report.push({ size: size.name, screen: 'mais', ...(await audit(page)) });
      await page.keyboard.press('Escape');
    }
    // Treino ao vivo
    await items.first().click(); await page.waitForTimeout(300);
    const start = page.locator('.today-card').getByRole('button', { name: /Começar treino/ });
    if (await start.count()) {
      await start.click();
      await expect(page.locator('.live')).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/${size.name}-live.png` });
      report.push({ size: size.name, screen: 'live', ...(await audit(page)) });
    }
    fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
  });
}
