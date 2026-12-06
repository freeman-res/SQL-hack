const { chromium, expect } = require('@playwright/test');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

(async () => {
  const server = spawn(process.execPath, [path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js'),
    '--host', '127.0.0.1', '--port', '5187', '--strictPort'],
    { cwd: path.resolve(__dirname, '..'), stdio: 'pipe' });
  let output = '';
  server.stdout.on('data', data => { output += data; });
  server.stderr.on('data', data => { output += data; });
  let browser;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (server.exitCode !== null) throw new Error(output);
      try { ready = (await fetch('http://127.0.0.1:5187/tests/feature-regressions.html')).ok; } catch { /* Wait for the development server. */ }
      if (ready) break;
      await delay(100);
    }
    if (!ready) throw new Error('Vite did not start: ' + output);
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:5187/tests/feature-regressions.html');
    await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
    await expect(page.getByText('NDVI до: 0; после: 0.5; изменение: 0.5.')).toBeVisible();
    await page.getByRole('button', { name: 'Сравнить', exact: true }).click();
    await expect(page.getByText('NDVI до: 0; после: 0.5; изменение: 0.5.')).toBeVisible();
    console.log('PASS repeated completed comparison loads metrics');
    await expect(page.getByText('Анализ №202: completed', { exact: true })).toBeVisible();
    await page.getByLabel('Порог NDVI').fill('0.35');
    await page.getByRole('button', { name: 'Запустить анализ', exact: true }).click();
    await expect(page.getByText('Анализ №1: completed', { exact: true })).toBeVisible();
    await expect(page.getByText('Параметры результата: RED 1, NIR 2, порог NDVI 0.35.')).toBeVisible();
    console.log('PASS cached analysis outside first 100 rows opens by returned ID');
    if (errors.length) throw new Error(errors.join('\n'));
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
