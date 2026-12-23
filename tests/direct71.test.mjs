import test from 'node:test';
import assert from 'node:assert/strict';
import { creaClient71, creaAccesso71, ATTIVO71 } from '../direct71.mjs';
import { LTS_ENDPOINTS } from '../lts-client.mjs';
import { memCore } from '../core60.mjs';
/** V7.1: client di accesso diretto contro Supabase Auth e RPC sp71 simulati (dati sintetici). Nessuna rete reale. */
const ORIGIN = new URL(LTS_ENDPOINTS.loginEndpoint).origin, UID = '00000000-0000-4000-8000-000000000001', UID2 = '00000000-0000-4000-8000-000000000002';
const righe = n => Array.from({ length: n }, (_, i) => ({ key: 'site:manual:' + String(i).padStart(3, '0'), kind: 'site', data: { name: 'Cliente ' + i, city: 'C' + i } }));
function server() {
  const S = { utenti: { 'p@x.it': { pw: 'segreta', uid: UID, totp: true }, 'n@x.it': { pw: 'segreta', uid: UID2, totp: false } }, tok: new Map(), ambiti: new Map([[UID, ['clienti', 'storico']]]), gen: 1, rows: righe(11), log: [], down: false, ttl: 3600, n: 0 };
  const nuovo = (uid, aal) => { const t = 'tok-' + ++S.n, r = 'ref-' + S.n; S.tok.set(t, { uid, aal }); S.tok.set(r, { uid, aal, refresh: true }); return { access_token: t, refresh_token: r, expires_in: S.ttl, user: { id: uid, factors: S.utenti[Object.keys(S.utenti).find(e => S.utenti[e].uid === uid)].totp ? [{ id: 'f1', factor_type: 'totp', status: 'verified' }] : [] } }; };
  const f = async (url, o) => {
    const u = new URL(url), b = JSON.parse(o.body || '{}'), t = (o.headers.Authorization ?? '').slice(7), sess = S.tok.get(t); S.log.push(u.pathname + u.search);
    assert.equal(u.origin, ORIGIN); assert.equal(o.credentials, 'omit'); assert.ok(o.headers.apikey);
    if (S.down) throw new TypeError('Failed to fetch');
    const res = (status, j) => ({ ok: status < 300, status, json: async () => j });
    if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') { const x = S.utenti[b.email]; return x && x.pw === b.password ? res(200, nuovo(x.uid, 'aal1')) : res(400, { error: 'invalid_grant' }); }
    if (u.pathname === '/auth/v1/token') { const x = S.tok.get(b.refresh_token); if (!x?.refresh) return res(400, {}); S.tok.delete(b.refresh_token); return res(200, nuovo(x.uid, x.aal)); }
    if (/\/challenge$/.test(u.pathname)) return sess ? res(200, { id: 'ch1' }) : res(401, {});
    if (/\/verify$/.test(u.pathname)) return sess && b.code === '123456' && b.challenge_id === 'ch1' ? res(200, nuovo(sess.uid, 'aal2')) : res(422, {});
    if (u.pathname === '/auth/v1/logout') { S.tok.delete(t); return res(204, {}); }
    if (u.pathname === '/rest/v1/rpc/sp71_snapshot') {
      if (!sess || sess.scaduto) return res(401, {}); const sc = S.ambiti.get(sess.uid); if (sess.aal !== 'aal2' || !sc) return res(403, {});
      if (b.p_after && b.p_version !== S.gen) return res(409, {});
      const rows = sc.includes('clienti') ? S.rows : [], da = b.p_after ? rows.findIndex(r => r.key === b.p_after) + 1 : 0, pag = rows.slice(da, da + 8);
      return res(200, { version: S.gen, enabled: true, lastOk: '2027-01-05T08:00:00Z', lastAttempt: '2027-01-05T08:00:00Z', anomaly: null, rows: b.p_after === null && b.p_version === S.gen ? [] : pag, next: da + 8 < rows.length ? pag.at(-1).key : null,
        unchanged: !b.p_after && b.p_version === S.gen, scopes: sc, memory: !b.p_after && sc.includes('storico') ? { viaggi: 3, autisti: 1, autistiInattivi: 0, viaggiInattivi: 0, giorniConDati: 1, autistaGiorni: 1, clienti: 1, localita: 1, importiMancanti: 0, senzaImporto: 0, giorniObiettivo: 0, giornateIncomplete: 0, mesiObiettivo: 0, autistaMesi: 1, mesiIncompleti: 0, minutiDedotti: 0, importoRegistrato: 10500, mediaGiornoAutista: 10500, dal: '2027-01-01', al: '2027-01-01', perGiornoSettimana: [0, 0, 0, 0, 0, 1, 0] } : null });
    }
    return res(404, {});
  };
  return { S, f };
}

test('V7.1 predefinito spento: nessuna richiesta, comandi disabilitati', async () => {
  assert.equal(ATTIVO71, false); const { S, f } = server(), a = creaAccesso71({ cliente: creaClient71({ f }), core: () => memCore() });
  const html = a.carta(); assert.match(html, /Non attivo/); assert.ok((html.match(/ disabled/g) ?? []).length >= 3); await a.leggi(); assert.equal(S.log.length, 0);
});

test('V7.1 accesso: password + Authenticator; senza TOTP rifiutato con uscita; refresh; progetto non verificato ⇒ nessuna richiesta', async () => {
  const { S, f } = server(); let t = 0; const c = creaClient71({ f, now: () => t });
  await assert.rejects(() => c.accedi('n@x.it', 'segreta'), /Authenticator non configurato/); assert.equal(S.log.at(-1), '/auth/v1/logout?scope=local'); assert.equal(c.autenticato, false);
  await assert.rejects(() => c.accedi('p@x.it', 'no'), { status: 400 }); await assert.rejects(() => c.verifica('123456'), /Accedi prima/);
  await c.accedi('p@x.it', 'segreta'); assert.equal(c.autenticato, false); await assert.rejects(() => c.verifica('12'), /sei cifre/); await assert.rejects(() => c.verifica('000000'), { status: 422 });
  await c.verifica('123456'); assert.deepEqual([c.autenticato, c.uid], [true, UID]);
  t = 3600 * 1000 - 10000; await c.cloudPage(); assert.equal(S.log.at(-2), '/auth/v1/token?grant_type=refresh_token', 'rinnovo prima della scadenza');
  await c.esci(); assert.equal(c.autenticato, false); assert.equal(S.log.at(-1), '/auth/v1/logout?scope=local');
  const n = S.log.length, x = creaClient71({ f, pins: ['0'.repeat(64)] }); await assert.rejects(() => x.accedi('p@x.it', 'segreta'), /non verificato/); assert.equal(S.log.length, n);
});

test('V7.1 conservazione: ultimo snapshot valido in IndexedDB; rete assente, sessione scaduta e ricarica non lo cancellano; 403 lo nasconde; nessun token salvato', async () => {
  const { S, f } = server(), m = new Map(), core = () => memCore(m), entra = async c => { await c.accedi('p@x.it', 'segreta'); await c.verifica('123456'); };
  let c = creaClient71({ f }), a = creaAccesso71({ attivo: true, cliente: c, core }); await entra(c); await a.leggi();
  assert.deepEqual([a.ultimo.dati.version, a.ultimo.dati.buckets.site.length, a.ultimo.dati.memoria.viaggi, a.ultimo.dati.scopes], [1, 11, 3, ['clienti', 'storico']]);
  assert.doesNotMatch(JSON.stringify([...m]), /tok-|ref-|segreta/, 'mai token o password su disco');
  S.down = true; await a.leggi(); assert.equal(a.ultimo.dati.buckets.site.length, 11); assert.match(a.carta(), /Rete assente: resta l’ultimo snapshot valido/); S.down = false;
  // Generazione cambiata durante la lettura: lettura ripetuta, nessun miscuglio.
  S.rows = righe(12); S.gen = 2; const vecchia = S.gen; const f0 = f; let primo = true;
  c = creaClient71({ f: async (u, o) => { const r = await f0(u, o); if (primo && /sp71_snapshot/.test(u) && JSON.parse(o.body).p_after === null) { primo = false; S.gen = vecchia + 1; } return r; } }); a = creaAccesso71({ attivo: true, cliente: c, core }); await entra(c); await a.leggi();
  assert.deepEqual([a.ultimo.dati.version, a.ultimo.dati.buckets.site.length], [3, 12]);
  // Snapshot non valido (righe duplicate): rifiutato, resta il precedente.
  S.rows = [...righe(3), righe(1)[0]]; S.gen = 4; await a.leggi(); assert.equal(a.ultimo.dati.version, 3); assert.match(a.carta(), /duplicato/);
  // Sessione scaduta: fine sessione, snapshot conservato e mostrato.
  S.rows = righe(12); for (const v of S.tok.values()) v.scaduto = true; await a.leggi(); assert.equal(c.autenticato, false); assert.match(a.carta(), /Sessione terminata.*ultimo snapshot valido/); assert.equal(a.ultimo.dati.version, 3);
  // Ricarica: nuova istanza, nessuna sessione, snapshot dal disco.
  const r = creaAccesso71({ attivo: true, cliente: creaClient71({ f }), core }); await r.carica(); assert.equal(r.ultimo.dati.version, 3); assert.match(r.carta(), /sessione non attiva/);
  // Ambiti ridotti dal server: il nuovo snapshot sostituisce il precedente (niente dati fuori ambito).
  c = creaClient71({ f }); a = creaAccesso71({ attivo: true, cliente: c, core }); await entra(c); S.ambiti.set(UID, ['clienti']); S.gen = 5; await a.leggi(); assert.deepEqual([a.ultimo.dati.memoria, a.ultimo.dati.scopes], [null, ['clienti']]);
  // Revoca: 403 ⇒ sessione chiusa, snapshot di quell'account non più mostrato (anche dopo ricarica).
  S.ambiti.delete(UID); S.gen = 6; await a.leggi(); assert.equal(a.ultimo, null); assert.match(a.carta(), /Accesso revocato/);
  const r2 = creaAccesso71({ attivo: true, cliente: creaClient71({ f }), core }); await r2.carica(); assert.equal(r2.ultimo, null);
  S.ambiti.set(UID, ['clienti']); c = creaClient71({ f }); a = creaAccesso71({ attivo: true, cliente: c, core }); await entra(c); await a.leggi(); assert.equal(a.ultimo.dati.version, 6, 'riconcessione: nuova lettura completa');
});
