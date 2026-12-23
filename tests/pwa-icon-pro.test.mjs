import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url));
const manifest = JSON.parse(read('manifest.json')), html = read('index.html').toString(), sw = read('sw.js').toString();
const icons = ['icons/icon-pro-192.png', 'icons/icon-pro-512.png', 'icons/icon-pro.svg'];
test('Icona Pro: URL nuovi, identità PWA invariata', () => {
  assert.deepEqual(manifest.icons.map(i => i.src), icons);
  assert.deepEqual([manifest.id, manifest.scope, manifest.start_url, manifest.name, manifest.short_name], ['./', './', './', 'LTS Smart Planning V7.1.0', 'Smart Planning']);
  assert.match(html, /rel="apple-touch-icon" href="icons\/icon-pro-192\.png"/);
  assert.match(html, /rel="icon" href="icons\/icon-pro\.svg"/);
});
test('Icona Pro: asset validi e tutti compresi nel precache', () => {
  const files = [...sw.match(/const FILES = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.equal(new Set(files.map(f => f === './' ? 'index.html' : f)).size, 72);
  for (const f of icons) assert.ok(files.includes(f) && read(f).length > 0);
  for (const n of [192, 512]) { const p = read(`icons/icon-pro-${n}.png`); assert.equal(p.subarray(0, 8).toString('hex'), '89504e470d0a1a0a'); assert.equal(p.readUInt32BE(16), n); assert.equal(p.readUInt32BE(20), n); }
  assert.match(read('icons/icon-pro.svg').toString(), /viewBox="0 0 1024 1024"/);
});
