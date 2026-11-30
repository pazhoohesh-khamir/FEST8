const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { createReadStream, readFileSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } = require('node:fs');
const { once } = require('node:events');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { tmpdir } = require('node:os');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const tracks = readdirSync('schemas/coding').sort().map(name =>
  JSON.parse(readFileSync(join('schemas', 'coding', name), 'utf8')));
const docs = join(process.cwd(), 'docs');
const decompress = 'from zipfile import ZipFile; import sys; ZipFile(sys.argv[1]).extractall(sys.argv[2])';

async function main() {
  const temp = mkdtempSync(join(tmpdir(), 'fest8-browser-'));
  const server = createServer((request, response) => {
    const name = request.url.replace(/^\/FEST8\//, '');
    if (!/^(?:index\.html|logo\.png|downloads\/[\w-]+\.zip)$/.test(name)) {
      response.writeHead(404).end();
      return;
    }
    const type = name.endsWith('.zip') ? 'application/zip' :
      name.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8';
    response.setHeader('Content-Type', type);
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
    assert.ok(await page.locator('header img').evaluate(image => image.complete && image.naturalWidth > 0));
    assert.match(await page.locator('header').innerText(), /قطب کدنویسی و هوش مصنوعی استان هرمزگان - پژوهش سرای دانش آموزی خمیر/);
    assert.ok(await page.locator('#download').isDisabled());
    assert.equal(await page.locator('#track option:not([value=""])').count(), 9);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    for (const track of tracks) {
      await page.selectOption('#track', track.id);
      const pending = page.waitForEvent('download');
      await page.click('#download');
      const download = await pending;
      assert.equal(download.suggestedFilename(), track.id + '.zip');
      assert.equal(await download.failure(), null);
      execFileSync('python', ['-c', decompress, await download.path(), join(temp, track.id)]);
    }

    for (const track of tracks) {
      const extracted = join(temp, track.id);
      const cmd = readFileSync(join(extracted, 'بررسی مستندات پروژه.cmd'), 'ascii');
      const payload = Buffer.from(cmd.trimEnd().split('\r\n').at(-1), 'base64').toString('utf8');
      const [, html] = payload.match(/Start-ProjectChecker \$env:FEST8_CHECKER_PATH '([^']+)'/);
      writeFileSync(join(extracted, 'بررسی مستندات پروژه.html'), Buffer.from(html, 'base64'));
    }

    await page.context().setOffline(true);
    const offlineRequests = [];
    page.on('request', request => {
      if (/^https?:/.test(request.url())) offlineRequests.push(request.url());
    });

    for (const track of tracks) {
      const extracted = join(temp, track.id);
      await page.goto(pathToFileURL(join(extracted, 'بررسی مستندات پروژه.html')).href);
      assert.equal(await page.locator('#track').count(), 0);
      assert.equal(await page.locator('.track-title').innerText(), track.title);
      await page.locator('#archive').setInputFiles(join(docs, 'downloads', track.id + '.zip'));
      await page.locator('#result .red').first().waitFor();
      assert.match(await page.locator('#result').innerText(), /فایل لازم را در پوشه قرار دهید/);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    }

    const track = tracks.at(-1);
    const folder = join(temp, track.id, 'پوشه اثر');
    const identity = track.documents[0];
    mkdirSync(join(folder, identity.path), { recursive: true });
    writeFileSync(join(folder, identity.path, 'نمونه.txt'), 'نمونه ساختگی');
    const extracted = join(temp, track.id);
    await page.locator('#folder').setInputFiles(extracted);
    await page.getByText('در بررسی اولیه ایرادی پیدا نشد. موارد زیر را مرور کنید.').waitFor();
    assert.equal(await page.getByText('مسیر خارج از قالب', { exact: false }).count(), 0);
    assert.ok(!(await page.locator('#choose-archive').isVisible()));

    rmSync(folder, { recursive: true });
    await page.locator('#folder').setInputFiles(extracted);
    await page.getByText(/مستنداتی در زیرپوشه/).waitFor();
    assert.ok(await page.locator('#choose-archive').isVisible());

    mkdirSync(join(folder, identity.path), { recursive: true });
    writeFileSync(join(folder, identity.path, 'نمونه.txt'), 'نمونه ساختگی');
    const chooser = page.waitForEvent('filechooser');
    await page.click('#choose-folder');
    await (await chooser).setFiles(folder);
    await page.getByText('در بررسی اولیه ایرادی پیدا نشد. موارد زیر را مرور کنید.').waitFor();
    assert.equal(await page.locator('#result .red').count(), 0);
    const report = join(extracted, 'automatic.html');
    const html = readFileSync(join(extracted, 'بررسی مستندات پروژه.html'), 'utf8');
    const initial = [{ path: identity.path + '/نمونه.txt', size: 12 }];
    writeFileSync(report, html.replace('const INITIAL_FILES = null;', 'const INITIAL_FILES = ' + JSON.stringify(initial) + ';'));
    await page.goto(pathToFileURL(report).href);
    await page.getByText('در بررسی اولیه ایرادی پیدا نشد. موارد زیر را مرور کنید.').waitFor();
    assert.ok(!(await page.locator('#choose-folder').isVisible()));
    assert.equal(await page.locator('#result .red').count(), 0);
    assert.deepEqual(offlineRequests, []);
    assert.deepEqual(errors, []);
    console.log('Chromium passed: logo, 9 public downloads, 9 single-file offline checks, mobile and folder picker');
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
