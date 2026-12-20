import test from 'node:test';
import assert from 'node:assert/strict';
import { readCloud, cloudImport } from '../cloud51.mjs';
import { createClient } from '../lts-client.mjs';

const version = n => n + ':' + 'd'.repeat(32);
const head = { version: version(1), enabled: true, lastOk: '2026-12-19T13:00:00Z', lastAttempt: null, anomaly: null, memory: [
  {city:'NAPOLI',trips:3,days:2}, {city:'ROMA',trips:2,days:1},
] };
const site = { key: 'site:1', kind: 'site', data: { name: 'Sede', city: 'Napoli', address: 'Via A' } };
const driver = { key: 'driver:1', kind: 'driver', data: { id: '00000000-0000-4000-8000-000000000001', name: 'Autista', status: 'active' } };

test('cloud: scarta le pagine superate e ricomincia una sola volta', async () => {
  const calls = [];
  const c = { async cloudPage(v, a) {
    calls.push([v,a]);
    if (calls.length === 1) return { ...head, rows: [driver], next: driver.key };
    if (calls.length === 2) throw Object.assign(new Error('stale'), { status: 409 });
    if (calls.length === 3) return { ...head, version: version(2), rows: [driver], next: driver.key };
    return { ...head, version: version(2), rows: [site], next: null };
  } };
  const out = await readCloud(c);
  assert.deepEqual(calls, [[null,undefined],[version(1),driver.key],[null,undefined],[version(2),driver.key]]);
  assert.equal(cloudImport(out).locationsNew.length,1);
  assert.deepEqual(out.memory,[{city:'NAPOLI',trips:3,days:2}]);
});

test('cloud: riusa la generazione e scarta la copia allo stop', async () => {
  const snapshot = await readCloud({cloudPage: async () => ({...head, rows:[site], next:null})});
  const ready = await readCloud({cloudPage: async value => {
    assert.equal(value, head.version);
    return {...head, anomaly:'LIMITE_PILOTA', unchanged:true};
  }},snapshot);
  assert.equal(ready.buckets,snapshot.buckets);
  assert.equal(ready.info.anomaly,'LIMITE_PILOTA');
  const stopped = await readCloud({cloudPage: async () => ({...head,enabled:false})},ready);
  assert.equal(stopped.buckets,undefined);
});

test('cloud: il client invia solo bearer MFA al gateway previsto e chiude alla revoca', async () => {
  const calls = [];
  const client = createClient(undefined, async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push([url,body,opts]);
    if (body.action === 'login') return Response.json({ role:'admin', user_id:'u', access_token:'initial' });
    if (body.action === 'mfa-verify') return Response.json({ role:'admin', user_id:'u', access_token:'verified',
      refresh_token:'fixture-refresh', expires_in:3600, mfa_enrolled:true, mfa_verified:true });
    return Response.json({}, {status:403});
  });
  await client.login('fixture','fixture');
  await assert.rejects(() => client.cloudPage(),/Authenticator/);
  await client.verifyTotp('123456');
  await assert.rejects(() => client.cloudPage(version(1)), {status:403});
  const [url,body,opts] = calls.at(-1);
  assert.match(url,/\.supabase\.co\/rest\/v1\/rpc\/sp51_snapshot$/);
  assert.deepEqual(body,{p_version:version(1),p_after:null});
  assert.equal(opts.headers.Authorization,'Bearer verified');
  assert.match(opts.headers.apikey,/^sb_publishable_/);
  assert.equal(opts.cache,'no-store');
  assert.equal(client.authenticated,false);
});
