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
    const analyses = page.getByRole('region', { name: 'История анализов', exact: true });
    for (let i=0; i<10; i++) await analyses.getByRole('button', { name: 'Следующие результаты' }).click();
    await analyses.getByRole('button', { name: 'Открыть №1', exact: true }).click();
    await expect(page.getByText('Анализ №1: completed', { exact: true })).toBeVisible();
    await analyses.getByRole('button', { name: 'Предыдущие результаты' }).click();
    await analyses.getByRole('button', { name: 'Открыть №22', exact: true }).click();
    await expect(page.getByText('Анализ №22: completed', { exact: true })).toBeVisible();
    console.log('PASS paginated history selects exact analysis repeatedly');
    const comparisons = page.getByRole('region', { name: 'История сравнений', exact: true });
    await comparisons.getByRole('button', { name: 'Открыть №2', exact: true }).click();
    await expect(page.getByText('processing_error', { exact: true })).toBeVisible();
    await comparisons.getByRole('button', { name: 'Открыть №1', exact: true }).click();
    await expect(page.getByText('NDVI до: 0; после: 0.5; изменение: 0.5.')).toBeVisible();
    console.log('PASS failed and completed comparison history and parameters');
    await expect(page.getByRole('button', { name: 'Сохранить проверку', exact: true })).toBeDisabled();
    await page.getByLabel('Подходящее доказательство', { exact: true }).selectOption('7');
    await page.getByLabel('Сравнение для доказательства (необязательно)').selectOption('1');
    await page.getByLabel('Источник', { exact: true }).selectOption('inspection');
    await expect(page.getByRole('button', { name: 'Сохранить проверку', exact: true })).toBeDisabled();
    await page.getByLabel('Подходящее доказательство', { exact: true }).selectOption('8');
    await expect(page.getByText('Совместимых завершённых сравнений нет.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Сохранить проверку', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Сохранить проверку', exact: true })).toBeDisabled();
    const proof = await page.evaluate(() => window.featureWrites.find(w => w.path.endsWith('/verifications')).body);
    expect(proof).toMatchObject({ inspection_id: 8, observation_id: null, comparison_id: null });
    await page.getByLabel('Источник', { exact: true }).selectOption('observation');
    await page.getByLabel('Подходящее доказательство', { exact: true }).selectOption('7');
    await page.getByLabel('Сравнение для доказательства (необязательно)').selectOption('1');
    await page.getByRole('button', { name: 'Сохранить проверку', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Сохранить проверку', exact: true })).toBeDisabled();
    expect(await page.evaluate(() => window.featureWrites.filter(w => w.path.endsWith('/verifications')).at(-1).body))
      .toMatchObject({ inspection_id: null, observation_id: 7, comparison_id: 1 });
    console.log('PASS candidate switches reset incompatible evidence and repeated saves');
    await page.getByRole('button', { name: 'Редактировать границу на карте' }).click();
    let editor = page.getByRole('region', { name: 'Редактор границы', exact: true });
    await editor.getByRole('button', { name: 'Вершина 1', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await editor.getByRole('button', { name: 'Отменить правку', exact: true }).click();
    await editor.getByRole('button', { name: 'Отменить редактирование', exact: true }).click();
    expect(await page.evaluate(() => window.featureWrites.filter(w => w.path.endsWith('/boundary')).length)).toBe(0);
    await page.getByRole('button', { name: 'Редактировать границу на карте' }).click();
    editor = page.getByRole('region', { name: 'Редактор границы', exact: true });
    await editor.getByRole('button', { name: 'Вершина 1', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await editor.getByLabel('Источник границы').fill('reject');
    await editor.getByRole('button', { name: 'Сохранить границу', exact: true }).click();
    await expect(editor.getByRole('alert')).toContainText('Контур пересекает себя');
    await editor.getByLabel('Источник границы').fill('Edited survey');
    await editor.getByRole('button', { name: 'Сохранить границу', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await page.getByRole('button', { name: 'Редактировать границу на карте' }).click();
    await expect(page.getByLabel('Источник границы')).toHaveValue('Edited survey');
    const saved = await page.evaluate(() => window.featureWrites.filter(w => w.path.endsWith('/boundary')).at(-1).body.geometry.coordinates[0]);
    expect(saved[0][0]).toBeGreaterThan(39);
    expect(saved[0]).toEqual(saved.at(-1));
    console.log('PASS boundary edit, undo, cancel, rejected save, retry and reopen');
    await page.goto('http://127.0.0.1:5187/tests/feature-regressions.html?readonly');
    await expect(page.getByRole('region', { name: 'История сравнений', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Редактировать границу на карте' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Сохранить проверку', exact: true })).toHaveCount(0);
    console.log('PASS operator can read history without agronomist write controls');
    await page.goto('http://127.0.0.1:5187/tests/feature-regressions.html?empty');
    await page.getByRole('button', { name: 'Редактировать границу на карте' }).click();
    editor = page.getByRole('region', { name: 'Редактор границы', exact: true });
    await editor.getByLabel('Долгота центра').fill('39');
    await editor.getByLabel('Широта центра').fill('55');
    await editor.getByRole('button', { name: 'Открыть участок', exact: true }).click();
    const canvas = editor.getByRole('group', { name: 'Карта редактирования границы' });
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    for (const [x,y] of [[.35,.35],[.65,.35],[.65,.65],[.35,.65]])
      await page.mouse.click(box.x+box.width*x,box.y+box.height*y);
    await expect(editor.getByRole('button', { name: /^Вершина / })).toHaveCount(4);
    const vertex = await editor.getByRole('button', { name: 'Вершина 1', exact: true }).boundingBox();
    await page.mouse.move(vertex.x+vertex.width/2,vertex.y+vertex.height/2);
    await page.mouse.down();
    await page.mouse.move(vertex.x+vertex.width/2+12,vertex.y+vertex.height/2+8,{steps:5});
    await page.mouse.up();
    await editor.getByRole('button', { name: 'Удалить вершину', exact: true }).click();
    await expect(editor.getByRole('button', { name: /^Вершина / })).toHaveCount(3);
    await editor.getByRole('button', { name: 'Отменить правку', exact: true }).click();
    await expect(editor.getByRole('button', { name: /^Вершина / })).toHaveCount(4);
    await editor.getByLabel('Источник границы').fill('New survey');
    await editor.getByRole('button', { name: 'Сохранить границу', exact: true }).click();
    await expect(editor).toHaveCount(0);
    const drawn = await page.evaluate(() => window.featureWrites.at(-1).body.geometry.coordinates[0]);
    expect(drawn).toHaveLength(5);
    expect(drawn[0]).toEqual(drawn[4]);
    expect(drawn.every(([x,y]) => x>38 && x<40 && y>54 && y<56)).toBe(true);
    console.log('PASS new georeferenced boundary drawing, drag, deletion and undo');

    if (errors.length) throw new Error(errors.join('\n'));
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
