// Start `pnpm dev` first, then run `node scripts/smoke-web.mjs`.
import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '南方马，2,10' }).click();
  await page.getByRole('button', { name: '落点 1,8' }).click();
  await page.getByText('轮到北方').waitFor();
  await page.getByRole('button', { name: /四国组队/ }).click();
  await page.locator('.player strong').getByText('东方', { exact: true }).waitFor();
  await page.getByRole('button', { name: /四国混战/ }).click();
  await page.locator('.player strong').getByText('西方', { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${process.env.TEMP || '.'}/double-xiangqi-mobile.png`, fullPage: true });
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('Browser smoke test passed: moving, mode switching, and mobile rendering.');
} finally {
  await browser.close();
}
