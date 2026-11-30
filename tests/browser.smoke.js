const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { createReadStream, readFileSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } = require('node:fs');
const { once } = require('node:events');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { tmpdir } = require('node:os');
const { chromium } = require('playwright');

const tracks = readdirSync('schemas/coding').sort().map(name =>
  JSON.parse(readFileSync(join('schemas', 'coding', name), 'utf8')));
const docs = join(process.cwd(), 'docs');

async function main() {
  const temp = mkdtempSync(join(tmpdir(), 'fest8-browser-'));
  const server = createServer((request, response) => {
    const name = request.url.replace(/^\/FEST8\//, '');
    if (!/^(?:index\.html|downloads\/[\w-]+\.zip|schema-editor\.html)$/.test(name)) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('Content-Type', name.endsWith('.zip') ? 'application/zip' : 'text/html; charset=utf-8');
    createReadStream(join(docs, name)).pipe(response);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.FEST8_CHROMIUM_PATH });
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, acceptDownloads: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const base = 'http://127.0.0.1:' + server.address().port + '/FEST8/';
    await page.goto(base + 'index.html');
    assert.equal(await page.locator('#track option').count(), 9);
    for (const track of tracks) {
      await page.selectOption('#track', track.id);
      assert.equal(await page.locator('#templates details').count(), 4);
      assert.equal(await page.locator('#rubric tr').count(), track.rubric.criteria.length);
      assert.equal(await page.locator('#details li').count(), track.documents.length);
      const pending = page.waitForEvent('download');
      await page.click('#ziplink');
      const download = await pending;
      assert.equal(download.suggestedFilename(), track.id + '.zip');
      assert.equal(await download.failure(), null);
    }

    await page.selectOption('#track', '04-desktop');
    await page.locator('#steps input').first().check();
    await page.selectOption('[data-condition=ai]', 'yes');
    await page.reload();
    await page.selectOption('#track', '04-desktop');
    assert.ok(await page.locator('#steps input').first().isChecked());
    assert.equal(await page.locator('[data-condition=ai]').inputValue(), 'yes');

    await page.selectOption('#track', '09-cyber-defense');
    const identity = tracks.at(-1).documents[0];
    const folder = join(temp, 'پوشه اثر');
    mkdirSync(join(folder, identity.path), { recursive: true });
    writeFileSync(join(folder, identity.path, 'نمونه.txt'), 'نمونه ساختگی');
    await page.locator('#folder').setInputFiles(folder);
    await page.click('#run');
    await page.locator('#result .yellow').waitFor();
    assert.equal(await page.locator('#result .red').count(), 0);
    const pendingReport = page.waitForEvent('download');
    await page.click('#report');
    const report = await pendingReport;
    const result = JSON.parse(readFileSync(await report.path(), 'utf8'));
    assert.equal(result.track, '09-cyber-defense');
    assert.equal(result.input, 'folder');
    assert.ok(!JSON.stringify(result).includes('نمونه.txt'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

    await page.goto(base + 'schema-editor.html');
    assert.ok(await page.locator('#save').isEnabled());
    const schemaText = await page.locator('#json').inputValue();
    const invalid = JSON.parse(schemaText);
    invalid.rubric.criteria[0].points += 1;
    await page.fill('#json', JSON.stringify(invalid));
    assert.ok(await page.locator('#save').isDisabled());
    await page.fill('#json', schemaText);
    assert.ok(await page.locator('#save').isEnabled());

    await page.context().setOffline(true);
    const offlineRequests = [];
    page.on('request', request => {
      if (/^https?:/.test(request.url())) offlineRequests.push(request.url());
    });
    await page.goto(pathToFileURL(join(docs, 'offline.html')).href);
    for (const track of tracks) {
      await page.selectOption('#track', track.id);
      await page.locator('#archive').setInputFiles(join(docs, 'downloads', track.id + '.zip'));
      await page.click('#run');
      await page.locator('#result .red').first().waitFor();
      assert.ok(await page.locator('#report').isEnabled());
      assert.match(await page.locator('#result').innerText(), /تعداد فایل ناکافی/);
    }
    assert.deepEqual(offlineRequests, []);
    assert.deepEqual(errors, []);
    console.log('Chromium passed for 9 tracks over HTTP and offline, including progress, editor, ZIP, folder and report');
  } finally {
    await browser?.close();
    server.close();
    rmSync(temp, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
