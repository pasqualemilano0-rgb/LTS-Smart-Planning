import test from 'node:test';
import assert from 'node:assert/strict';
import { banco, haMiniflare, UTENTE } from './d1-sim.mjs';
/** V6.9 Fase 1: spazio operativo condiviso su D1 locale (Miniflare) con ruoli server-side admin/programmatore/piazzale. Dati sintetici, nessuna risorsa cloud. */
const T = (n, f) => test(n, haMiniflare ? { timeout: 120000 } : { skip: 'Miniflare assente: non eseguito' }, f);
async function rig() {
  const b = await banco();
  for (const [u, r] of [['A', 'admin'], ['B', 'programmatore'], ['C', 'piazzale']]) await b.db.prepare('INSERT INTO ruoli (spazio, utente_id, ruolo) VALUES (?, ?, ?)').bind('lts', UTENTE[u], r).run();
  const api = async (tok, metodo, p, corpo) => { const r = await b.f('http://d1.local' + p, { method: metodo, headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined }); return { stato: r.status, json: await r.json() }; };
  const entra = async (u, o = { spazio: 'lts' }) => api(null, 'POST', '/v1/auth/login', { lts_token: 'lts-token-' + u + '-0123456789', ...o });
  const tok = async u => (await entra(u)).json.sessione;
  let n = 0; const push = (t, changes) => api(t, 'POST', '/v1/push', { client: 'disp-' + n, opid: 'op-' + String(++n).padStart(8, '0'), changes });
  const pull = (t, since = 0) => api(t, 'GET', '/v1/pull?since=' + since);
  return { ...b, api, entra, tok, push, pull };
}
const viaggio = (k, base, extra = {}) => ({ t: 'viaggi', k, op: 'put', base, body: { id: 'V' + k.slice(-5), cliente: 'ALFA', valore: 77, tariffaCents: 5000, container: 'MSCU1234567', ...extra } });
const evento = (tipo, o = {}) => ({ t: 'osservazioni', k: 'ev-' + tipo + '-' + Math.random().toString(36).slice(2, 10), op: 'put', base: 0, body: { tipo, container: 'MSCU1234567', ts: '2027-01-05T08:00:00Z', ...o } });

T('spazio condiviso: PC e smartphone vedono la stessa generazione; revisioni, conflitto 409 senza perdita, idempotenza', async () => {
  const b = await rig(); try {
    const pc = await b.tok('A'), tel = await b.tok('B'), k = 'viaggio-00000001';
    assert.equal((await b.entra('A')).json.ruolo, 'admin'); assert.equal((await b.entra('A')).json.scopo, (await b.entra('B')).json.scopo, 'stesso spazio');
    assert.equal((await b.push(pc, [viaggio(k, 0)])).stato, 200);
    const visto = await b.pull(tel); assert.deepEqual(visto.json.righe.map(r => [r.k, r.rev, r.body.valore]), [[k, 1, 77]]);
    const [x, y] = await Promise.all([b.push(pc, [viaggio(k, 1, { ora: '08:00' })]), b.push(tel, [viaggio(k, 1, { ora: '09:00' })])]);
    assert.deepEqual([x.stato, y.stato].sort(), [200, 409], 'una sola modifica vince, l’altra riceve conflitto');
    const fin = (await b.pull(pc)).json.righe.at(-1); assert.equal(fin.rev, 2); assert.ok(['08:00', '09:00'].includes(fin.body.ora));
    const r1 = await b.api(pc, 'POST', '/v1/push', { client: 'pc', opid: 'ripetuta-0001', changes: [viaggio('viaggio-00000002', 0)] }), r2 = await b.api(pc, 'POST', '/v1/push', { client: 'pc', opid: 'ripetuta-0001', changes: [viaggio('viaggio-00000002', 0)] });
    assert.deepEqual([r1.stato, r2.stato, r2.json.replay], [200, 200, true]);
    const pers = (await b.entra('A', { profilo: 'base' })).json.sessione; assert.deepEqual((await b.pull(pers)).json.righe, [], 'profilo personale isolato dallo spazio');
  } finally { await b.chiudi(); }
});

T('ruoli server-side: piazzale senza compensi né config, solo eventi confermati con container; programmatore senza ripristino; revoca immediata', async () => {
  const b = await rig(); try {
    const adm = await b.tok('A'), prg = await b.tok('B'), pz = await b.tok('C');
    await b.push(adm, [viaggio('viaggio-00000001', 0), { t: 'config', k: 'tariffe', op: 'put', base: 0, body: { soglia: 1 } }]);
    const vista = (await b.pull(pz)).json.righe; assert.deepEqual(vista.map(r => r.t), ['viaggi']); assert.equal(JSON.stringify(vista).match(/valore|tariffa|77|5000/), null);
    assert.equal(vista[0].body.container, 'MSCU1234567');
    for (const c of [viaggio('viaggio-00000009', 0), evento('aggancio'), evento('arrivo', { container: 'X1' }), evento('arrivo', { valore: 5 }), evento('volo')]) assert.equal((await b.push(pz, [c])).stato, 400, JSON.stringify(c.body));
    assert.equal((await b.push(pz, [evento('aggancio', { conferma: true }), evento('arrivo')])).stato, 200);
    assert.equal((await b.api(prg, 'GET', '/v1/pull?since=0&canale=m')).json.righe.length, 2, 'eventi confermati visibili al programmatore');
    for (const [t, p] of [[pz, '/v1/backup'], [pz, '/v1/manutenzione'], [prg, '/v1/ripristino/inizia'], [prg, '/v1/manutenzione']]) assert.equal((await b.api(t, 'POST', p, {})).stato, 403, p);
    assert.equal((await b.api(adm, 'POST', '/v1/backup', {})).stato, 200);
    assert.equal((await b.entra('C', { spazio: 'altro' })).stato, 403, 'nessun ruolo nello spazio');
    await b.db.prepare("UPDATE ruoli SET ruolo = 'programmatore' WHERE utente_id = ?").bind(UTENTE.C).run(); assert.equal((await b.pull(pz)).stato, 401, 'cambio ruolo: sessione chiusa');
    await b.db.prepare('UPDATE ruoli SET attivo = 0 WHERE utente_id = ?').bind(UTENTE.B).run(); assert.equal((await b.pull(prg)).stato, 401, 'ruolo revocato: sessione chiusa');
    assert.equal((await b.entra('B')).stato, 403);
    const audit = (await b.db.prepare("SELECT evento FROM audit WHERE evento = 'ruolo-negato'").all()).results.length; assert.equal(audit, 4);
  } finally { await b.chiudi(); }
});

test('worker D1: nessuna via di scrittura verso Registro/Supabase (solo verifica sessione LTS in lettura)', async () => {
  const { readFileSync } = await import('node:fs'), src = readFileSync(new URL('../d1/worker.mjs', import.meta.url), 'utf8');
  assert.deepEqual([...src.matchAll(/\bfetch\((?!req, env0\))([^,]+),/g)].map(m => m[1]), ['env.LTS_AUTH_URL'], 'unica chiamata esterna: verifica sessione');
  assert.doesNotMatch(src, /lts_account|lts_company|lts_shared|\/rest\/v1|service_role|SUPABASE/i);
});
