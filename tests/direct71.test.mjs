import test from 'node:test';
import assert from 'node:assert/strict';
import { creaClient71, creaAccesso71, ATTIVO71, filtra, custodiaScheda } from '../direct71.mjs';
import { LTS_ENDPOINTS } from '../lts-client.mjs';
import { memCore } from '../core60.mjs';
/** V7.1: client di accesso diretto contro Supabase Auth e RPC sp71 simulati (dati sintetici). Nessuna rete reale. */
const ORIGIN = new URL(LTS_ENDPOINTS.loginEndpoint).origin, A = '00000000-0000-4000-8000-000000000001', N = '00000000-0000-4000-8000-000000000002', B = '00000000-0000-4000-8000-000000000003';
const KIND = { site: 'clienti', driver: 'autisti', tariff: 'tariffe', extra: 'tariffe' };
const MEMO = { viaggi: 3, autisti: 1, autistiInattivi: 0, viaggiInattivi: 0, giorniConDati: 1, autistaGiorni: 1, clienti: 1, localita: 1, importiMancanti: 0, senzaImporto: 0, giorniObiettivo: 0, giornateIncomplete: 0, mesiObiettivo: 0, autistaMesi: 1, mesiIncompleti: 0, minutiDedotti: 0, importoRegistrato: 10500, mediaGiornoAutista: 10500, dal: '2027-01-01', al: '2027-01-01', perGiornoSettimana: [0, 0, 0, 0, 0, 1, 0] };
const righe = (n, pre = 'Cliente ') => [...Array.from({ length: n }, (_, i) => ({ key: 'site:manual:' + String(i).padStart(3, '0'), kind: 'site', data: { name: pre + i, city: 'C' + i } })),
  { key: 'tariff:1', kind: 'tariff', data: { id: 't1', client: 'X', city: 'Y', cents: 1 } }, { key: 'driver:1', kind: 'driver', data: { id: A, name: 'Autista' } }];
function server() {
  const S = { utenti: { 'a@x.it': { uid: A, totp: true }, 'n@x.it': { uid: N, totp: false }, 'b@x.it': { uid: B, totp: true } }, tok: new Map(), ambiti: new Map([[A, ['clienti', 'storico', 'tariffe']], [B, ['clienti']]]),
    gen: 1, rows: { [A]: righe(11), [B]: righe(2, 'Cliente B ') }, log: [], down: false, ttl: 3600, n: 0, rotti: 0 };
  const nuovo = (uid, aal) => { const t = 'header.' + Buffer.from(JSON.stringify({iss:ORIGIN+'/auth/v1',role:'authenticated',sub:uid,aal})).toString('base64url') + '.tok-' + ++S.n, r = 'ref-' + S.n; S.lastAccess=t; S.tok.set(t, { uid, aal }); S.tok.set(r, { uid, aal, refresh: true }); return { access_token: t, refresh_token: r, expires_in: S.ttl, user: { id: uid, factors: Object.values(S.utenti).find(x => x.uid === uid).totp ? [{ id: 'f1', factor_type: 'totp', status: 'verified' }] : [] } }; };
  const f = async (url, o) => {
    const u = new URL(url), b = JSON.parse(o.body || '{}'), t = (o.headers.Authorization ?? '').slice(7), sess = S.tok.get(t); S.log.push(u.pathname + u.search + (b.p_version !== undefined ? '#' + b.p_version : ''));
    assert.equal(u.origin, ORIGIN); assert.equal(o.credentials, 'omit'); assert.ok(o.headers.apikey);
    if (S.down || (S.rotti && /sp71/.test(u.pathname) && --S.rotti === 0)) throw new TypeError('Failed to fetch');
    const res = (status, j) => ({ ok: status < 300, status, json: async () => j });
    if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') { const x = S.utenti[b.email]; return x && b.password === 'segreta' ? res(200, (({user,...rest})=>({...rest,user:{id:user.id}}))(nuovo(x.uid,'aal1'))) : res(400, {}); }
    if (u.pathname === '/auth/v1/token') { const x = S.tok.get(b.refresh_token); if (!x?.refresh) return res(400, {}); S.tok.delete(b.refresh_token); return res(200, nuovo(x.uid, x.aal)); }
    if (u.pathname === '/auth/v1/user') return sess && !sess.refresh ? res(200, {id:sess.uid, factors:Object.values(S.utenti).find(x=>x.uid===sess.uid).totp ? [{id:'f1',factor_type:'totp',status:'verified'}] : []}) : res(401, {});
    if (/\/challenge$/.test(u.pathname)) return sess ? res(200, { id: 'ch1' }) : res(401, {});
    if (/\/verify$/.test(u.pathname)) return sess && b.code === '123456' && b.challenge_id === 'ch1' ? res(200, (({user,...rest})=>rest)(nuovo(sess.uid,'aal2'))) : res(422, {});
    if (u.pathname === '/auth/v1/logout') { S.tok.delete(t); return res(204, {}); }
    if (u.pathname === '/rest/v1/rpc/sp71_snapshot') {
      if (!sess || sess.scaduto) return res(401, {}); const sc = S.ambiti.get(sess.uid); if (sess.aal !== 'aal2' || !sc) return res(403, {});
      if (b.p_after && b.p_version !== S.gen) return res(409, {});
      const rows = S.rows[sess.uid].filter(r => sc.includes(KIND[r.kind])), da = b.p_after ? rows.findIndex(r => r.key === b.p_after) + 1 : 0, ugu = !b.p_after && b.p_version === S.gen, pag = ugu ? [] : rows.slice(da, da + 8);
      return res(200, { version: S.gen, enabled: true, lastOk: '2027-01-05T08:00:00Z', lastAttempt: '2027-01-05T08:00:00Z', anomaly: null, rows: pag, next: !ugu && da + 8 < rows.length ? pag.at(-1).key : null,
        unchanged: ugu, scopes: sc, memory: !b.p_after && sc.includes('storico') ? MEMO : null });
    }
    return res(404, {});
  };
  return { S, f };
}
/** Scheda: sessionStorage propria; dispositivo: IndexedDB e archivio attivo condivisi. */
/** Dispositivo: IndexedDB, archivio attivo e canale tra schede condivisi; `muto` simula avvisi persi. */
const dispositivo = () => { const D = { m: new Map(), acc: null, admin: false, muto: false, ascolti: new Set() };
  D.canale = () => { let f = null; const io = m => f?.(m); D.ascolti.add(io); return { invia: m => { if (!D.muto) for (const g of D.ascolti) if (g !== io) setTimeout(() => g(m), 0); }, ascolta: h => { f = h; } }; }; return D; };
const quiete = () => new Promise(r => setTimeout(r, 5));
function scheda(D, srv, o = {}) {
  const ss = o.ss ?? new Map(), custodia = custodiaScheda(() => ({ getItem: () => ss.get('k') ?? null, setItem: (k, v) => ss.set('k', v), removeItem: () => ss.delete('k') }));
  const h = { applicati: [], ritirati: [], account: () => D.acc, libero: () => !D.admin, entra: async uid => { if (D.rifiuta) return false; D.acc = uid; return true; }, applica: d => { h.applicati.push(d); return ''; }, ritira: m => h.ritirati.push(m) };
  const c = creaClient71({ f: srv.f, custodia, now: o.now }), a = creaAccesso71({ attivo: true, soloOnline:o.soloOnline??false, finePilota:o.finePilota,ora:o.ora, cliente: c, core: () => memCore(D.m), host: h, canale: D.canale });
  const entra = async (email = 'a@x.it') => { await c.accedi(email, 'segreta'); await c.verifica('123456'); await a.entra(); };
  return { c, a, h, ss, entra, nomi: () => a.dati?.buckets?.site?.map(x => x.name) ?? null };
}

test('V7.1 configurazione OFF: nessuna richiesta, comandi disabilitati', async () => {
  assert.equal(ATTIVO71, true); const { S, f } = server(), a = creaAccesso71({ attivo:false, cliente: creaClient71({ f }), core: () => memCore() });
  const html = a.carta(); assert.match(html, /Non attivo/); assert.ok((html.match(/ disabled/g) ?? []).length >= 3); await a.avvio(); await a.leggi(); assert.equal(S.log.length, 0);
});

test('V7.1 accesso: password + Authenticator; senza TOTP rifiutato con uscita; rinnovo; progetto non verificato ⇒ nessuna richiesta', async () => {
  const { S, f } = server(); let t = 0; const ss = new Map(), c = creaClient71({ f, now: () => t, custodia: { leggi: () => null, salva: x => ss.set('k', x), togli: () => ss.delete('k') } });
  await assert.rejects(() => c.accedi('n@x.it', 'segreta'), /Authenticator non configurato/); assert.equal(S.log.at(-1), '/auth/v1/logout?scope=local'); assert.equal(c.autenticato, false);
  await assert.rejects(() => c.accedi('a@x.it', 'no'), { status: 400 }); await assert.rejects(() => c.verifica('123456'), /Accedi prima/);
  await c.accedi('a@x.it', 'segreta'); assert.equal(c.autenticato, false); await assert.rejects(() => c.verifica('12'), /sei cifre/); await assert.rejects(() => c.verifica('000000'), { status: 422 });
  await c.verifica('123456'); assert.deepEqual([c.autenticato, c.uid, ss.get('k').uid], [true, A, A]);
  t = 3600 * 1000 - 10000; await c.cloudPage(); assert.equal(S.log.at(-2), '/auth/v1/token?grant_type=refresh_token', 'rinnovo prima della scadenza'); assert.equal(ss.get('k').refresh, 'ref-' + S.n, 'credenziale di rinnovo aggiornata nella scheda');
  await c.esci(); assert.deepEqual([c.autenticato, ss.has('k')], [false, false]); assert.equal(S.log.at(-1), '/auth/v1/logout?scope=local');
  const n = S.log.length, x = creaClient71({ f, pins: ['0'.repeat(64)] }); await assert.rejects(() => x.accedi('a@x.it', 'segreta'), /non verificato/); assert.equal(S.log.length, n);
});

test('V7.1 ambiti cambiati a generazione invariata: dati non più permessi tolti subito, poi rilettura completa (anche se fallisce)', async () => {
  const srv = server(), D = dispositivo(), t = scheda(D, srv); await t.entra();
  assert.deepEqual([t.a.dati.version, t.a.dati.buckets.site.length, t.a.dati.buckets.tariff.length, t.a.dati.memoria.viaggi], [1, 11, 1, 3]);
  // Riduzione: niente più storico e tariffe, stessa generazione. La prima pagina dice «invariato», ma gli ambiti no.
  srv.S.ambiti.set(A, ['clienti']); srv.S.log.length = 0; srv.S.rotti = 2; await t.a.leggi();
  assert.deepEqual(srv.S.log.filter(x => /sp71/.test(x)), ['/rest/v1/rpc/sp71_snapshot#1', '/rest/v1/rpc/sp71_snapshot#null'], 'rilettura completa senza versione');
  const salvato = D.m.get('snap:' + A).dati; assert.deepEqual([salvato.memoria, salvato.buckets.tariff, salvato.buckets.site.length, salvato.scopes], [null, [], 11, ['clienti']], 'invalidazione persistita anche se la rilettura fallisce');
  assert.deepEqual([t.a.dati.memoria, t.a.dati.buckets.tariff, t.h.ritirati.at(-1)], [null, [], 'ambiti cambiati']); assert.deepEqual(t.h.applicati.at(-1).buckets.tariff, [], 'app riallineata ai soli ambiti permessi');
  await t.a.leggi(); assert.deepEqual([t.a.dati.scopes, t.a.dati.buckets.site.length], [['clienti'], 11]);
  // Ampliamento: rilettura completa, nuovi dati senza cambio di generazione.
  srv.S.ambiti.set(A, ['clienti', 'storico', 'tariffe']); await t.a.leggi(); assert.deepEqual([t.a.dati.memoria.viaggi, t.a.dati.buckets.tariff.length, t.a.dati.scopes], [3, 1, ['clienti', 'storico', 'tariffe']]);
  assert.deepEqual(filtra(t.a.dati, ['clienti']).buckets.driver, []);
});

test('V7.1 segregazione: dati di A mai visibili dopo uscita, accesso di B (anche senza cache), revoca, 403 o sessione scaduta; A li ritrova', async () => {
  const srv = server(), D = dispositivo(), t = scheda(D, srv); await t.entra();
  assert.equal(t.nomi().length, 11); assert.ok(t.h.applicati.length >= 1);
  // Uscita
  await t.c.esci(); assert.equal(t.a.dati, null, 'nessun dato di A senza sessione');
  // B senza cache, server irraggiungibile: niente di A.
  srv.S.down = true; await assert.rejects(() => t.entra('b@x.it')); srv.S.down = false;
  await t.c.accedi('b@x.it', 'segreta'); await t.c.verifica('123456'); srv.S.down = true; await t.a.entra(); srv.S.down = false;
  assert.deepEqual([D.acc, t.a.dati], [B, null], 'B offline senza cache: vuoto'); assert.doesNotMatch(t.a.carta(), /Cliente 1|a71-gen/);
  await t.a.leggi(); assert.deepEqual(t.nomi(), ['Cliente B 0', 'Cliente B 1']);
  // B revocato: 403 ⇒ sessione chiusa, credenziale della scheda tolta, dati di B nascosti e bloccati.
  srv.S.ambiti.delete(B); srv.S.gen = 2; await t.a.leggi(); assert.deepEqual([t.a.dati, t.c.autenticato, t.ss.has('k'), D.m.get('snap:' + B).bloccato, t.h.ritirati.at(-1)], [null, false, false, true, 'accesso revocato']);
  // A rientra offline: i SUOI dati salvati, subito.
  await t.c.accedi('a@x.it', 'segreta'); await t.c.verifica('123456'); srv.S.down = true; await t.a.entra(); srv.S.down = false;
  assert.deepEqual([t.nomi()?.length, t.h.applicati.at(-1).buckets.site.length], [11, 11]); assert.match(t.a.carta(), /Rete assente/);
  // Sessione scaduta (rinnovo rifiutato): dati nascosti.
  for (const v of srv.S.tok.values()) v.scaduto = true; await t.a.leggi(); assert.deepEqual([t.a.dati, t.h.ritirati.at(-1)], [null, 'sessione terminata']);
  assert.doesNotMatch(JSON.stringify([...D.m]), /tok-|ref-|segreta/, 'mai token o password in IndexedDB');
});

test('V7.1 ricarica e schede concorrenti: ripresa solo dell’account della scheda e dell’archivio attivo; letture in volo non mostrate dopo uscita', async () => {
  const srv = server(), D = dispositivo(), t = scheda(D, srv); await t.entra(); const ss = t.ss;
  // Ricarica offline: stessa scheda (sessionStorage), dati salvati da riconfermare.
  srv.S.down = true; let r = scheda(D, srv, { ss }); await r.a.avvio(); assert.deepEqual([r.c.uid, r.c.confermato, r.nomi()?.length], [A, false, 11]); assert.match(r.a.carta(), /da riconfermare/); srv.S.down = false;
  // Ricarica online: rinnovo e lettura.
  r = scheda(D, srv, { ss }); await r.a.avvio(); assert.deepEqual([r.c.confermato, r.nomi().length], [true, 11]);
  // Nuova scheda senza sessione: niente dati di nessuno.
  const v = scheda(D, srv); await v.a.avvio(); assert.equal(v.a.dati, null);
  // Seconda scheda: accesso di B ⇒ archivio del dispositivo passa a B; la scheda di A smette di mostrare A.
  await v.entra('b@x.it'); assert.deepEqual([D.acc, v.nomi()], [B, ['Cliente B 0', 'Cliente B 1']]); assert.equal(r.a.dati, null, 'scheda A: archivio attivo di un altro account');
  // Ricarica della scheda di A con archivio di B: nessun rimbalzo di archivio, sessione di A chiusa, nessun dato; B intatto.
  const r2 = scheda(D, srv, { ss }); await r2.a.avvio(); assert.deepEqual([D.acc, r2.a.dati, r2.c.autenticato, ss.has('k'), v.nomi().length], [B, null, false, false, 2]); assert.match(r2.a.carta(), /archivio di un altro account/);
  // Archivio non commutabile (bloccato): sessione chiusa, nessun dato.
  D.rifiuta = true; const r3 = scheda(D, srv); await r3.entra('b@x.it'); assert.deepEqual([r3.a.dati, r3.c.autenticato], [null, false]); assert.match(r3.a.carta(), /archivio di un altro account/); D.rifiuta = false;
  // Lettura in volo e uscita: salvata solo per il suo account, mai mostrata.
  let sblocca; const lento = { f: async (u, o) => { const x = await srv.f(u, o); if (/sp71/.test(u)) await new Promise(res => (sblocca = res)); return x; } };
  const w = scheda(D, lento); await w.c.accedi('b@x.it', 'segreta'); await w.c.verifica('123456'); D.acc = B; srv.S.rows[B] = righe(3, 'Nuovo B '); srv.S.gen = 9;
  const p = w.a.leggi(); await new Promise(res => setTimeout(res, 5)); await w.c.esci(); sblocca(); await p;
  assert.equal(w.a.dati, null); assert.equal(D.m.get('snap:' + B).dati.version, 9, 'salvato per B');
  // Accesso LTS Admin attivo nella scheda: Direct Sync non diventa seconda sorgente.
  D.admin = true; const z = scheda(D, srv); await z.entra(); assert.deepEqual([z.c.autenticato, z.a.dati], [false, null]); assert.match(z.a.carta(), /amministratore LTS attivo/);
});

/** Server con intercettazione per chiamata sp71 (n = progressivo): consente revoche, cambi di ambito e guasti a metà paginazione. */
const conGancio = (srv, g) => { let n = 0; return { f: async (u, o) => { if (/sp71/.test(u)) { const x = await g(++n, JSON.parse(o.body)); if (x) throw x; } return srv.f(u, o); } }; };
const rete = () => new TypeError('Failed to fetch');

test('V7.1 prima risposta: permessi ridotti tolti e salvati subito anche con nuova generazione e seconda pagina irraggiungibile', async () => {
  const srv = server(), D = dispositivo(); let g = () => null; const t = scheda(D, conGancio(srv, (n, b) => g(n, b))); await t.entra();
  srv.S.ambiti.set(A, ['clienti']); srv.S.gen = 2; const log = []; g = (n, b) => (log.push(b.p_version + ':' + (b.p_after ?? '-')), b.p_after ? rete() : null);
  await t.a.leggi();
  assert.deepEqual(log, ['1:-', 'null:-', '2:site:manual:007'], 'prima risposta, rilettura completa, seconda pagina irraggiungibile');
  const s = D.m.get('snap:' + A).dati; assert.deepEqual([s.version, s.scopes, s.memoria, s.buckets.tariff, s.buckets.site.length], [1, ['clienti'], null, [], 11], 'ultimo snapshot valido, senza dati non più permessi');
  assert.deepEqual([t.a.dati.memoria, t.a.dati.buckets.tariff, t.h.applicati.at(-1).buckets.tariff, t.h.ritirati.at(-1)], [null, [], [], 'ambiti cambiati']); assert.match(t.a.carta(), /Rete assente/);
});

test('V7.1 ambiti cambiati durante la paginazione: lettura parziale scartata, rilettura con i nuovi permessi', async () => {
  const srv = server(), D = dispositivo(); let g = () => null; const t = scheda(D, conGancio(srv, (n, b) => g(n, b))); await t.entra();
  srv.S.gen = 2; const log = []; let fatto = false;
  g = (n, b) => { log.push(b.p_version + ':' + (b.p_after ?? '-')); if (b.p_after && !fatto) { fatto = true; srv.S.ambiti.set(A, ['clienti', 'tariffe']); } return null; };
  await t.a.leggi();
  assert.deepEqual(log, ['1:-', '2:site:manual:007', 'null:-', '2:site:manual:007'], 'pagina 2 con ambiti diversi ⇒ rilettura completa');
  const s = D.m.get('snap:' + A).dati; assert.deepEqual([s.version, s.scopes, s.memoria, s.buckets.tariff.length, s.buckets.site.length], [2, ['clienti', 'tariffe'], null, 1, 11]);
  assert.equal(t.a.dati.memoria, null); assert.match(t.a.carta(), /Snapshot aggiornato/);
  // Cambi continui: al terzo tentativo si ferma, senza salvare letture parziali; i permessi ridotti restano applicati.
  srv.S.gen = 3; let k = 0; g = (n, b) => { if (b.p_after) srv.S.ambiti.set(A, ++k % 2 ? ['clienti'] : ['clienti', 'tariffe']); return null; };
  await t.a.leggi(); assert.match(t.a.carta(), /Ambiti cambiati durante la lettura/); assert.equal(D.m.get('snap:' + A).dati.version, 2); assert.deepEqual(D.m.get('snap:' + A).dati.buckets.tariff, []);
});

test('V7.1 revoca durante la paginazione: 403 sulla seconda pagina ⇒ nessun dato parziale, snapshot bloccato e nascosto, sessione chiusa', async () => {
  const srv = server(), D = dispositivo(); let g = () => null; const t = scheda(D, conGancio(srv, (n, b) => g(n, b))); await t.entra();
  srv.S.gen = 2; g = (n, b) => { if (b.p_after) srv.S.ambiti.delete(A); return null; };
  await t.a.leggi();
  const s = D.m.get('snap:' + A); assert.deepEqual([s.bloccato, s.dati, t.a.dati, t.c.autenticato, t.ss.has('k'), t.h.ritirati.at(-1)], [true, null, null, false, false, 'accesso revocato']);
});

test('V7.1 errore di rete a metà paginazione con ambiti invariati: ultimo snapshot intatto, nulla di parziale', async () => {
  const srv = server(), D = dispositivo(); let g = () => null; const t = scheda(D, conGancio(srv, (n, b) => g(n, b))); await t.entra();
  const prima = JSON.stringify(D.m.get('snap:' + A).dati); srv.S.rows[A] = righe(14, 'Nuovo '); srv.S.gen = 2; g = (n, b) => (b.p_after ? rete() : null);
  await t.a.leggi(); assert.equal(JSON.stringify(D.m.get('snap:' + A).dati), prima); assert.equal(t.a.dati.buckets.site[0].name, 'Cliente 0'); assert.match(t.a.carta(), /Rete assente/);
  g = () => null; await t.a.leggi(); assert.deepEqual([t.a.dati.version, t.a.dati.buckets.site.length], [2, 14]);
});

test('V7.1 schede concorrenti dello stesso account: letture simultanee con permessi ridotti, nessuna scheda mostra dati non più permessi', async () => {
  const srv = server(), D = dispositivo(), t1 = scheda(D, srv); await t1.entra(); const t2 = scheda(D, srv); await t2.entra();
  srv.S.ambiti.set(A, ['clienti']); srv.S.gen = 2; await Promise.all([t1.a.leggi(), t2.a.leggi()]);
  for (const t of [t1, t2]) assert.deepEqual([t.a.dati.version, t.a.dati.scopes, t.a.dati.memoria, t.a.dati.buckets.tariff], [2, ['clienti'], null, []]);
  assert.deepEqual(D.m.get('snap:' + A).dati.scopes, ['clienti']);
  // La scheda con lettura ancora sui vecchi ambiti non può salvare dati non permessi: ogni salvataggio è filtrato dagli ambiti della sua risposta.
  assert.ok([...D.m.values()].every(v => !v?.dati || v.dati.buckets.tariff.length === 0 || v.dati.scopes.includes('tariffe')));
});

test('V7.1 rollback a V6.9: 404 autorevole ⇒ dati ritirati e cache eliminata, non confuso con assenza rete', async () => {
  const srv = server(), D = dispositivo(); const t = scheda(D, srv); await t.entra();
  const orig = srv.f; srv.f = async (u, o) => (/sp71/.test(u) ? { ok: false, status: 404, json: async () => ({}) } : orig(u, o));
  const t2 = scheda(D, { f: (u, o) => srv.f(u, o) }); await t2.entra(); await quiete();
  assert.match(t2.a.carta(), /Funzione Direct Sync non disponibile \(404\)/);
  assert.deepEqual([D.m.get('snap:' + A).dati, D.m.get('snap:' + A).bloccato, t.a.dati, t2.c.autenticato], [null, true, null, false]);
});

for (const muto of [false, true]) test(`V7.1 concorrenza (1): A riduce gli ambiti; B riceve i nuovi ambiti e perde la rete alla pagina successiva ⇒ B nasconde subito storico e tariffe${muto ? ' (avviso tra schede perso)' : ''}`, async () => {
  const srv = server(), D = dispositivo(); let g = () => null; const a = scheda(D, srv); await a.entra(); const b = scheda(D, conGancio(srv, (n, x) => g(n, x))); await b.entra();
  assert.deepEqual([b.a.dati.memoria.viaggi, b.a.dati.buckets.tariff.length], [3, 1]); D.muto = muto;
  srv.S.ambiti.set(A, ['clienti']); await a.a.leggi(); await quiete(); const rev = D.m.get('snap:' + A).rev;
  assert.deepEqual([a.a.dati.memoria, a.a.dati.buckets.tariff], [null, []]);
  if (muto) assert.equal(b.a.dati.memoria.viaggi, 3, 'senza avviso B mostra ancora i vecchi ambiti finché non riceve una risposta');
  srv.S.gen = 2; g = (n, x) => (x.p_after ? rete() : null); await b.a.leggi(); await quiete();
  assert.deepEqual([b.a.dati.memoria, b.a.dati.buckets.tariff, b.a.dati.scopes, b.h.applicati.at(-1).memoria, b.h.applicati.at(-1).buckets.tariff], [null, [], ['clienti'], null, []]);
  assert.match(b.a.carta(), /Rete assente/); assert.equal(D.m.get('snap:' + A).rev, rev, 'nessuna scrittura parziale di B');
});

for (const muto of [false, true]) test(`V7.1 concorrenza (2): A ha una risposta sospesa; B riceve 403; A riprende ⇒ cache bloccata e dati nascosti in entrambe${muto ? ' (avviso tra schede perso)' : ''}`, async () => {
  // Risposta calcolata dal server PRIMA della revoca e consegnata DOPO (seconda pagina di A).
  let trattieni = null; const tardi = { f: async (u, o) => { const res = await srv.f(u, o); if (trattieni && /sp71/.test(u) && JSON.parse(o.body).p_after) await trattieni(); return res; } };
  const srv = server(), D = dispositivo(); const a = scheda(D, tardi); await a.entra(); const b = scheda(D, srv); await b.entra(); D.muto = muto;
  srv.S.rows[A] = righe(14, 'Nuovo '); srv.S.gen = 2; let riprendi; const sospesa = new Promise(r => (riprendi = r)), arrivata = new Promise(r => (trattieni = () => (r(), sospesa)));
  // La risposta della seconda pagina di A è calcolata prima della revoca e consegnata dopo.
  const conGancioTardi = a.a.leggi(); await arrivata;
  srv.S.ambiti.delete(A); await b.a.leggi(); await quiete();
  assert.deepEqual([b.a.dati, b.c.autenticato, D.m.get('snap:' + A).bloccato], [null, false, true]);
  if (!muto) assert.deepEqual([a.a.dati, a.c.autenticato], [null, false], 'avviso: A nascosta e sessione chiusa prima ancora della risposta');
  riprendi(); await conGancioTardi; await quiete();
  const s = D.m.get('snap:' + A); assert.deepEqual([s.bloccato, s.dati], [true, null], 'la risposta tardiva non annulla il blocco né salva la generazione 2');
  assert.deepEqual([a.a.dati, a.c.autenticato, b.a.dati], [null, false, null]); assert.ok(!a.h.applicati.some(d => d.version === 2), 'dati tardivi mai applicati');
  assert.doesNotMatch(a.a.carta() + b.a.carta(), /a71-gen|Nuovo/);
});

test('V7.1 riabilitazione solo dopo nuova autorizzazione: offline e vecchie sessioni non sbloccano; nuovo accesso accettato dal server sì', async () => {
  const srv = server(), D = dispositivo(), a = scheda(D, srv); await a.entra(); const b = scheda(D, srv); await b.entra();
  srv.S.ambiti.delete(A); await b.a.leggi(); await quiete(); assert.equal(D.m.get('snap:' + A).bloccato, true);
  // Rientro offline: dati bloccati non mostrati.
  await a.c.accedi('a@x.it', 'segreta'); await a.c.verifica('123456'); srv.S.down = true; await a.a.entra(); srv.S.down = false; assert.deepEqual([a.a.dati, D.m.get('snap:' + A).bloccato], [null, true]);
  // Nuovo accesso ma permesso ancora revocato: resta bloccato.
  await a.a.leggi(); assert.deepEqual([a.a.dati, D.m.get('snap:' + A).bloccato, a.c.autenticato], [null, true, false]);
  // Nuova autorizzazione e nuovo accesso: sbloccato, la scheda B resta senza sessione e senza dati finché non rientra.
  srv.S.ambiti.set(A, ['clienti']); await a.entra(); await quiete();
  assert.deepEqual([D.m.get('snap:' + A).bloccato, a.a.dati.scopes, a.a.dati.buckets.tariff, b.a.dati, b.c.autenticato], [false, ['clienti'], [], null, false]);
  await b.entra(); assert.deepEqual(b.a.dati.scopes, ['clienti']);
});

/** Risposta del server calcolata subito e consegnata solo al rilascio (per la prima richiesta che corrisponde). */
function trattieni(srv, re) {
  let rilascia, arrivata; const fermo = new Promise(r => (rilascia = r)), giunta = new Promise(r => (arrivata = r)); let usato = false;
  return { giunta, rilascia, f: async (u, o) => { const res = await srv.f(u, o); if (!usato && re.test(u)) { usato = true; arrivata(); await fermo; } return res; } };
}

test('V7.1 sola password: nessuna credenziale conservata; ricarica offline senza sessione né snapshot precedente', async () => {
  const srv = server(), D = dispositivo(), t = scheda(D, srv); await t.entra(); await t.c.esci();
  assert.ok(D.m.get('snap:' + A).dati, 'snapshot precedente presente sul dispositivo');
  await t.c.accedi('a@x.it', 'segreta'); assert.deepEqual([t.c.inAttesa, t.c.autenticato, t.ss.has('k')], [true, false, false], 'dopo la password: niente nella scheda');
  srv.S.down = true; const n = srv.S.log.length, r = scheda(D, srv, { ss: t.ss }); await r.a.avvio();
  assert.deepEqual([r.c.autenticato, r.c.uid, r.a.dati, srv.S.log.length], [false, null, null, n]); assert.doesNotMatch(r.a.carta(), /a71-gen|Cliente/); assert.match(r.a.carta(), /a71-login/);
  // Anche con una sessione AAL2 precedente nella stessa scheda: il nuovo accesso con sola password la toglie.
  srv.S.down = false; await t.entra(); assert.equal(t.ss.has('k'), true); await t.c.accedi('a@x.it', 'segreta'); assert.equal(t.ss.has('k'), false);
  srv.S.down = true; const r2 = scheda(D, srv, { ss: t.ss }); await r2.a.avvio(); assert.deepEqual([r2.c.autenticato, r2.a.dati], [false, null]);
});

test('V7.1 MFA fallita o non AAL2: nulla conservato, nessuno snapshot dopo la ricarica; MFA completata: ripresa anche offline', async () => {
  const srv = server(), D = dispositivo(), t = scheda(D, srv); await t.entra(); await t.c.esci();
  await t.c.accedi('a@x.it', 'segreta'); await assert.rejects(() => t.c.verifica('000000'), { status: 422 }); assert.deepEqual([t.c.autenticato, t.ss.has('k')], [false, false]);
  srv.S.down = true; let r = scheda(D, srv, { ss: t.ss }); await r.a.avvio(); assert.deepEqual([r.c.autenticato, r.a.dati], [false, null]); srv.S.down = false;
  // Verifica che restituisce un token dichiarato aal1: rifiutato, nulla conservato.
  const jwt = 'x.' + Buffer.from(JSON.stringify({ aal: 'aal1' })).toString('base64url') + '.y';
  const finto = { f: async (u, o) => { const res = await srv.f(u, o); if (!/\/verify$/.test(u)) return res; const d = await res.json(); return { ok: true, status: 200, json: async () => ({ ...d, access_token: jwt }) }; } };
  const v = scheda(D, finto); await v.c.accedi('a@x.it', 'segreta'); await assert.rejects(() => v.c.verifica('123456'), /Sessione non valida/); assert.deepEqual([v.c.autenticato, v.ss.has('k')], [false, false]);
  // MFA completata: credenziale AAL2 nella scheda; ricarica offline ⇒ dati dell'account da riconfermare.
  await t.c.verifica('123456').catch(() => {}); await t.entra(); assert.equal(JSON.parse(t.ss.get('k')).aal, 'aal2');
  srv.S.down = true; r = scheda(D, srv, { ss: t.ss }); await r.a.avvio(); assert.deepEqual([r.c.confermato, r.a.dati?.buckets.site.length], [false, 11]); assert.match(r.a.carta(), /da riconfermare/);
  // Credenziale senza marcatura AAL2 (formato precedente): ignorata.
  t.ss.set('k', JSON.stringify({ uid: A, refresh: 'ref-x' })); r = scheda(D, srv, { ss: t.ss }); await r.a.avvio(); assert.deepEqual([r.c.autenticato, r.a.dati], [false, null]);
});

test('V7.1 rinnovo tardivo dopo l’uscita: non adottato né conservato, sessione nuova chiusa sul server, nessun dato', async () => {
  const srv = server(), D = dispositivo(); let ora = 0; const h = trattieni(srv, /grant_type=refresh_token/), t = scheda(D, h, { now: () => ora }); await t.entra();
  ora = 3600 * 1000; const p = t.a.leggi(); await h.giunta; await t.c.esci(); h.rilascia(); await p;
  const nuovo = srv.S.lastAccess; assert.deepEqual([t.c.autenticato, t.ss.has('k'), t.a.dati, srv.S.tok.has(nuovo)], [false, false, null, false]);
  assert.equal(srv.S.log.at(-1), '/auth/v1/logout?scope=local'); const r = scheda(D, srv, { ss: t.ss }); await r.a.avvio(); assert.deepEqual([r.c.autenticato, r.a.dati], [false, null]);
});

test('V7.1 rinnovo tardivo dopo la revoca (403 in un’altra scheda): non riapre la sessione né sblocca la cache', async () => {
  const srv = server(), D = dispositivo(); let ora = 0; const h = trattieni(srv, /grant_type=refresh_token/), a = scheda(D, h, { now: () => ora }); await a.entra(); const b = scheda(D, srv); await b.entra();
  ora = 3600 * 1000; const p = a.a.leggi(); await h.giunta; srv.S.ambiti.delete(A); await b.a.leggi(); await quiete();
  assert.deepEqual([a.c.autenticato, D.m.get('snap:' + A).bloccato], [false, true]); h.rilascia(); await p; await quiete();
  assert.deepEqual([a.c.autenticato, a.ss.has('k'), a.a.dati, b.a.dati, D.m.get('snap:' + A).bloccato, srv.S.tok.has(srv.S.lastAccess)], [false, false, null, null, true, false]);
});

test('V7.1 verifica MFA tardiva dopo l’uscita e password tardiva dopo un nuovo accesso: mai adottate', async () => {
  const srv = server(), D = dispositivo(), h = trattieni(srv, /\/verify$/), t = scheda(D, h); await t.c.accedi('a@x.it', 'segreta');
  const p = t.c.verifica('123456'); await h.giunta; await t.c.esci(); h.rilascia(); await assert.rejects(p, { status: 401 });
  assert.deepEqual([t.c.autenticato, t.c.inAttesa, t.ss.has('k'), srv.S.tok.has(srv.S.lastAccess)], [false, false, false, false]);
  const h2 = trattieni(srv, /grant_type=password/), u = scheda(D, h2), q = u.c.accedi('a@x.it', 'segreta'); await h2.giunta; await u.c.esci(); h2.rilascia(); await assert.rejects(q, { status: 401 });
  assert.deepEqual([u.c.inAttesa, u.ss.has('k')], [false, false]);
});

test('V7.1 sessioni concorrenti: rinnovo unico per scheda; schede con credenziali separate (sola password ≠ AAL2)', async () => {
  const srv = server(), D = dispositivo(); let ora = 0; const t = scheda(D, srv, { now: () => ora }); await t.entra();
  ora = 3600 * 1000; const n = srv.S.log.filter(x => /refresh_token/.test(x)).length;
  await Promise.all([t.c.cloudPage(), t.c.cloudPage(), t.c.cloudPage()]); assert.equal(srv.S.log.filter(x => /refresh_token/.test(x)).length, n + 1, 'un solo rinnovo (rotazione del refresh token)'); assert.equal(t.c.autenticato, true);
  const u = scheda(D, srv); await u.c.accedi('a@x.it', 'segreta'); assert.deepEqual([t.ss.has('k'), u.ss.has('k')], [true, false]);
  srv.S.down = true; const ru = scheda(D, srv, { ss: u.ss }), rt = scheda(D, srv, { ss: t.ss }); await ru.a.avvio(); await rt.a.avvio();
  assert.deepEqual([ru.a.dati, rt.a.dati?.buckets.site.length], [null, 11], 'solo la scheda con sessione AAL2 riprende');
});

test('Direct Sync OFF anche con un client già autenticato: nessuna rete e nessuna importazione', async () => {
  const srv = server(), D = dispositivo(), t = scheda(D, srv); await t.entra(); const n = srv.S.log.length, prima = t.h.applicati.length;
  const off = creaAccesso71({attivo:false,cliente:t.c,core:()=>memCore(D.m),host:t.h});
  await off.avvio(); await off.leggi(); await off.entra();
  assert.equal(srv.S.log.length,n); assert.equal(t.h.applicati.length,prima); assert.equal(off.dati,null);assert.equal(D.m.get('snap:'+A).dati,null);assert.equal(t.ss.size,0);
});
test('Collaudo finale: tutti gli ambiti insieme, stop server esplicito, due schede e riaccesso', async () => {
  const srv=server(), D=dispositivo();
  srv.S.ambiti.set(A,['clienti','autisti','tariffe','storico']); srv.S.rows[A].push({key:'extra:adr',kind:'extra',data:{serviceKey:'adr',cents:1000}});
  const a=scheda(D,srv); await a.entra(); const b=scheda(D,srv); await b.entra();
  assert.deepEqual([a.a.dati.buckets.site.length,a.a.dati.buckets.driver.length,a.a.dati.buckets.tariff.length,a.a.dati.buckets.extra.length,a.a.dati.memoria.viaggi],[11,1,1,1,3]);
  const orig=srv.f; let spento=true;
  const g=scheda(D,{f:async(u,o)=>spento&&/sp71/.test(u)?{ok:true,status:200,json:async()=>({version:1,enabled:false,lastOk:'2027-01-05T08:00:00Z',rows:[],next:null,scopes:['clienti','autisti','tariffe','storico'],memory:MEMO})}:orig(u,o)});
  await g.entra(); await quiete();
  assert.deepEqual([D.m.get('snap:'+A).dati,D.m.get('snap:'+A).bloccato,a.c.autenticato,b.c.autenticato,g.c.autenticato],[null,true,false,false,false]);
  assert.match(g.a.carta(),/Direct Sync non attivo/);
  spento=false;await g.entra();assert.equal(g.a.dati.memoria.viaggi,3);
  assert.equal(a.a.dati,null);assert.equal(b.a.dati,null);
});
test('Risposta senza ambiti validi e memoria legacy: comportamento fail-closed', async () => {
  const srv=server(),D=dispositivo(),a=scheda(D,srv);await a.entra();
  const o=scheda(D,{f:async(u,o)=>/sp71/.test(u)?{ok:true,status:200,json:async()=>({version:1,enabled:true,lastOk:'2027-01-05T08:00:00Z',rows:[],next:null,scopes:['non-valido'],memory:MEMO})}:srv.f(u,o)});
  await o.entra();await quiete();assert.equal(o.a.dati,null);assert.equal(D.m.get('snap:'+A).dati,null);assert.equal(a.a.dati,null);
  assert.deepEqual(filtra({memory:[{city:'C1',trips:3,days:1}],memoria:MEMO,buckets:{}},['clienti']).memory,[]);
});

test('rilascio: token opaco o claim AAL2 assente non viene adottato', async () => {
 const srv=server(), f=async (url,o)=>{const r=await srv.f(url,o);if(url.endsWith('/verify')&&r.ok){const d=await r.json();return {...r,json:async()=>({...d,access_token:'opaque'})};}return r;};
 const saved=new Map(),c=creaClient71({f,custodia:{leggi:()=>null,salva:x=>saved.set('k',x),togli:()=>saved.delete('k')}});
 await c.accedi('a@x.it','segreta');await assert.rejects(c.verifica('123456'),/Sessione non valida/);assert.equal(c.autenticato,false);assert.equal(saved.size,0);
});

test('rilascio: identità restituita dopo MFA deve coincidere con quella del token', async()=>{
 const srv=server();let checks=0;const f=async (url,o)=>{const r=await srv.f(url,o);if(url.endsWith('/auth/v1/user')&&r.ok&&++checks===2){const d=await r.json();return {...r,json:async()=>({...d,id:B})};}return r;};
 const saved=new Map(),c=creaClient71({f,custodia:{leggi:()=>null,salva:x=>saved.set('k',x),togli:()=>saved.delete('k')}});
 await c.accedi('a@x.it','segreta');await assert.rejects(c.verifica('123456'),/Account o MFA non coerenti/);
 assert.equal(c.autenticato,false);assert.equal(c.inAttesa,false);assert.equal(saved.size,0);assert.equal(srv.S.log.at(-1),'/auth/v1/logout?scope=local');
});

test('pilot online-only: errore rete ritira cache, dati e credenziali ma non dati locali', async()=>{
 const srv=server(),D=dispositivo(),t=scheda(D,srv,{soloOnline:true,finePilota:new Date(Date.now()+600000).toISOString()});await t.entra();assert.ok(t.a.dati);
 srv.S.down=true;await t.a.leggi();assert.equal(t.a.dati,null);assert.equal(t.c.autenticato,false);assert.equal(t.ss.size,0);assert.equal(D.m.get('snap:'+A).dati,null);assert.equal(D.m.get('snap:'+A).bloccato,true);
 srv.S.down=false;await t.entra();assert.ok(t.a.dati);
});
test('pilot scaduto: stop locale, niente richieste, cache ritirata', async()=>{
 const srv=server(),D=dispositivo();let time=Date.parse('2027-01-02T10:00:00Z');const t=scheda(D,srv,{soloOnline:true,finePilota:'2027-01-02T10:01:00Z',ora:()=>time});await t.entra();assert.ok(t.a.dati);
 time+=61000;const n=srv.S.log.length;await t.a.leggi();assert.equal(srv.S.log.length,n);assert.equal(t.a.dati,null);assert.equal(t.ss.size,0);assert.equal(D.m.get('snap:'+A).dati,null);
 assert.match(t.a.carta(),/disabled/);
});
