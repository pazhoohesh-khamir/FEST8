const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { test } = require('node:test');
const { readZip } = require('../src/zip');
const { normalizePaths, validate } = require('../src/core');

test('reads all nine generated ZIP packages without inflating entries', async () => {
  for (const name of readdirSync('docs/downloads')) {
    const data = readFileSync('docs/downloads/' + name);
    const files = await readZip(new Blob([data]));
    assert.equal(files.length, 1);
    assert.ok(files.some(file => file.path === 'بررسی مستندات پروژه.html' && file.size > 1000));
  }
});

test('rejects a non-ZIP file and a truncated archive', async () => {
  const archive = readFileSync('docs/downloads/01-scientific-association.zip');
  await assert.rejects(readZip(new Blob(['hello'])), /نامعتبر/);
  await assert.rejects(readZip(new Blob([archive.subarray(0, -20)])), /نامعتبر/);
});

test('unwraps optional archive and project folders while keeping paths intact', () => {
  const schema = { documents: [{ path: '01 - گزارش' }] };
  const file = { path: '01 - گزارش/file.pdf', size: 10 };
  assert.deepEqual(normalizePaths([file], schema), [file]);
  assert.deepEqual(normalizePaths([{ ...file, path: 'پرونده/پوشه اثر/' + file.path }], schema), [file]);
  assert.deepEqual(normalizePaths([{ ...file, path: 'پوشه اثر/' + file.path }], schema), [file]);
});

test('classifies media with limited metadata as requiring review', () => {
  const schema = { team: [1], documents: [{
    title: 'فیلم', path: 'video', required: true, extensions: ['mp4'],
    video: { minSeconds: 20, maxSeconds: 30, width: 1280, height: 720 },
  }] };
  const context = { team: 1 };
  const video = { path: 'video/demo.mp4', size: 1000 };
  assert.equal(validate(schema, [video], context)[1].status, 'yellow');
  assert.equal(validate(schema, [{ ...video, media: { duration: 25, width: 1280, height: 720 } }], context)[1].status, 'yellow');
  assert.equal(validate(schema, [{ ...video, media: { duration: 5, width: 640, height: 360 } }], context)[1].status, 'red');
});
