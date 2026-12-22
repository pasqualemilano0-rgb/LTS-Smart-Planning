import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { banco, haMiniflare, U } from './d1-sim.mjs';
import { memCore, Archivio } from '../core60.mjs';
import { unisci } from '../lavoro.js';
import { httpTrasporto } from '../d1/client.mjs';
import { creaIntegrazioneD1 } from '../d1/integrazione.mjs';
import { LIMITI } from '../d1/worker.mjs';
/** V6.2.1 D1 Safety Patch — controprove OBBLIGATORIE (mai saltate): query per invocazione (Free 50, batch = 1), limite 500 MB per database, contatori delle quote, 429/503 e nuovi tentativi, backup automatico verificato, integrità del ripristino. D1 locale (Miniflare), dati sintetici. */
const aperti = []; after(async () => { for (const b of aperti) await b.chiudi(); });
const T = (n, f) => test(n, { timeout: 600000 }, async () => { assert.ok(haMiniflare, 'Miniflare obbligatorio per le controprove V6.2.1'); await f(); });
const nuovo = async o => { const b = await banco(o); aperti.push(b); return b; };
const sessione = async (b, profilo = 'base') => { const r = await b.f('http://d1.local/v1/auth/login', { method: 'POST', body: JSON.stringify({ lts_token: 'lts-token-A-0123456789', profilo }) }); return (await r.json()).sessione; };
const chiama = async (b, tok, m, p, c) => { const r = await b.f('http://d1.local' + p, { method: m, headers: { authorization: 'Bearer ' + tok }, body: c ? JSON.stringify(c) : undefined }); assert.ok(+r.headers.get('x-d1-query') > 0, 'contatore delle query per invocazione presente: ' + p); return { stato: r.status, json: await r.json(), q: +r.headers.get('x-d1-query'), righe: r.headers.get('x-d1-righe'), ra: r.headers.get('retry-after') }; };
const viaggio = (n, extra = {}) => ({ t: 'viaggi', k: U(n), op: 'put', base: 0, body: { id: 'V' + n, uid: U(n), uv: 2, cliente: 'C' + n, data: '2027-01-05', formato: '40', ...extra } });

T('limiti del piano Free: 500 MB per database (non 5 GB), 50 query per invocazione; scritture sospese con 507 vicino al limite di spazio', async () => {
  assert.equal(LIMITI.archivio_byte, 500e6); assert.equal(LIMITI.query_invocazione, 50);
  const b = await nuovo(), tok = await sessione(b), q = await chiama(b, tok, 'GET', '/v1/quota');
  assert.equal(q.json.limiti.archivio_byte, 500e6); assert.equal(q.json.archivio_limite, 500e6); assert.ok(q.json.archivio_byte > 0); assert.equal(q.json.archivio_perc, +(q.json.archivio_byte / 500e6).toFixed(6));
  const c = await nuovo({ vars: { LIMITE_ARCHIVIO_BYTE: '4096' } }), t2 = await sessione(c), r = await chiama(c, t2, 'POST', '/v1/push', { client: 'pc', opid: 'op-spazio-1', changes: [viaggio(1)] });
  assert.equal(r.stato, 507, JSON.stringify(r.json)); assert.equal(await c.db.prepare('SELECT COUNT(*) n FROM viaggi').first('n'), 0, 'nessuna scrittura');
  assert.equal((await chiama(c, t2, 'GET', '/v1/quota')).json.stato, 'critico');
  const d = await nuovo({ vars: { LIMITE_ARCHIVIO_BYTE: String(50e9) } }), t3 = await sessione(d); assert.equal((await chiama(d, t3, 'GET', '/v1/quota')).json.archivio_limite, 500e6, 'il limite non si può alzare');
});
T('conflitti 409 su 200 cambiamenti: righe lette con DB.batch(), query per invocazione ≤ 50 e indipendenti dal numero di cambiamenti', async () => {
  const b = await nuovo(), tok = await sessione(b), N = 200, prima = Array.from({ length: N }, (_, i) => viaggio(i + 1));
  assert.equal((await chiama(b, tok, 'POST', '/v1/push', { client: 'pc', opid: 'op-base-0001', changes: prima })).stato, 200);
  const q = []; for (const n of [1, 50, N]) {
    const r = await chiama(b, tok, 'POST', '/v1/push', { client: 'tel', opid: 'op-confl-' + n, changes: prima.slice(0, n).map(c => ({ ...c, body: { ...c.body, cliente: 'X' } })) });
    assert.equal(r.stato, 409); assert.equal(r.json.conflitti.length, n, 'ogni riga in conflitto riportata'); assert.ok(r.json.conflitti.every(x => x.rev === 1 && x.body.cliente.startsWith('C'))); q.push(r.q);
  }
  assert.ok(Math.max(...q) <= 50, 'query per invocazione: ' + q); assert.equal(q[0], q[2], 'numero di query costante: ' + q);
  // conflitto di numero (viaggi.id) con 200 uid diversi: stessa garanzia
  const r = await chiama(b, tok, 'POST', '/v1/push', { client: 'tab', opid: 'op-num-0001', changes: prima.map((c, i) => viaggio(1000 + i, { id: c.body.id })) });
  assert.equal(r.stato, 409); assert.equal(r.json.conflitti.filter(x => x.numero).length, N); assert.ok(r.q <= 50, 'query ' + r.q);
});
T('contatori delle quote: richieste e righe del registro quota coincidono con la somma delle intestazioni x-d1-righe', async () => {
  const b = await nuovo(), tok = await sessione(b); await b.db.prepare('DELETE FROM quota').run(); let n = 0, l = 0, s = 0;
  const somma = r => { n++; const [a, c] = r.righe.split('/').map(Number); l += a; s += c; return r; };
  somma(await chiama(b, tok, 'POST', '/v1/push', { client: 'pc', opid: 'op-quota-0001', changes: Array.from({ length: 120 }, (_, i) => viaggio(i + 1)) }));
  somma(await chiama(b, tok, 'GET', '/v1/pull?since=0&limit=500')); somma(await chiama(b, tok, 'POST', '/v1/backup', { completo: true })); somma(await chiama(b, tok, 'GET', '/v1/riepilogo'));
  const q = await b.db.prepare('SELECT * FROM quota').first(); assert.deepEqual([q.richieste, q.righe_lette, q.righe_scritte], [n, l, s]); assert.ok(s >= 120 * 2, 'scritture reali contate (righe + registro): ' + s); assert.ok(l > 0);
  const v = await chiama(b, tok, 'GET', '/v1/quota'); assert.equal(v.json.usati.richieste, n); assert.equal(v.json.percentuali.righe_scritte, +(s / LIMITI.righe_scritte).toFixed(4));
});
T('429 e 503: nessun nuovo tentativo immediato su quota (Retry-After riportato) e su D1 disabilitato; 503 transitorio e rete ritentati senza duplicazioni', async () => {
  const b = await nuovo(), chiamate = [], guasti = { push: 0 }, attese = [];
  const fx = async (u, i) => { const p = new URL(u).pathname; chiamate.push(p); if (p === '/v1/push' && guasti.push > 0) { guasti.push--; await b.f(u, i); throw new Error('rete interrotta dopo l\'invio'); } return b.f(u, i); };
  const tr = httpTrasporto('http://d1.local', { credenziale: async () => ({ access: 'lts-token-A-0123456789' }), attesa: async ms => { attese.push(ms); } }, fx);
  guasti.push = 2; let r = await tr.push({ client: 'pc', opid: 'op-retry-0001', changes: [viaggio(1)] });
  assert.equal(r.stato, 200); assert.equal(r.json.replay, true, 'ritentativo idempotente: risposta della prima esecuzione'); assert.deepEqual(attese, [250, 1000]); assert.equal(await b.db.prepare('SELECT COUNT(*) n FROM viaggi').first('n'), 1, 'nessun duplicato');
  // 429 per quota: una sola chiamata, Retry-After propagato
  await b.db.prepare('INSERT OR REPLACE INTO quota (giorno, richieste, righe_lette, righe_scritte) VALUES (?, 0, 0, 95000)').bind(new Date().toISOString().slice(0, 10)).run(); chiamate.length = 0; attese.length = 0;
  r = await tr.push({ client: 'pc', opid: 'op-retry-0002', changes: [viaggio(2)] }); assert.equal(r.stato, 429); assert.equal(r.ritenta, 3600); assert.deepEqual(chiamate, ['/v1/push']); assert.deepEqual(attese, []);
  // 503 transitorio (LTS non raggiungibile al login) ritentato; 503 «D1 disabilitato» mai ritentato
  const seq = [503, 503, 200]; let k = 0; const t503 = httpTrasporto('http://x', { credenziale: async () => ({ access: 'tok-123456789' }), attesa: async () => {} }, async (u) => { const st = new URL(u).pathname === '/v1/auth/login' ? seq[k++] : 200; return new Response(JSON.stringify(st === 503 ? { errore: 'LTS non raggiungibile' } : { sessione: 's', scopo: 'x', righe: [], seq: 0 }), { status: st }); });
  assert.equal((await t503.pull(0)).stato, 200); assert.equal(k, 3);
  let n = 0; const dis = httpTrasporto('http://x', { credenziale: async () => ({ access: 'tok-123456789' }), attesa: async () => assert.fail('nessuna attesa') }, async () => { n++; return new Response(JSON.stringify({ errore: 'D1 disabilitato: attivazione consentita solo dopo il GO indipendente' }), { status: 503 }); });
  assert.equal((await dis.pull(0)).stato, 503); assert.equal(n, 1);
  // client completo: fermo distinto e ritenta
  const c = await nuovo({ vars: { D1_ATTIVO: '0' } }), D = c.dispositivo('PC', { fetch: c.f }); await D.attiva(); D.crea(); await D.salvaLocale(); const s = await D.sync(); assert.equal(s.fermo, 'disabilitato');
});
/** App simulata con la STESSA integrazione dell'interfaccia (v616). */
function app(b, f = b.f) {
  const core = memCore(), S = { trips: [], sospesi: [], drivers: [{ id: 'D1', nome: 'Autista Uno' }], locations: [{ id: 'L1', nome: 'Porto', tipo: 'porto' }], tt: { L1: { L1: 0 } }, locks: {}, cfg: {}, tomb: {}, seq: 1, assign: {} }, arch = new Archivio(core, { writer: 'app' }); arch.attacca(S); arch.mem = 'reale'; const st = { profilo: '', bloccato: '' };
  const ses = { core, archivio: arch, st, blocca: m => { st.bloccato ||= m; return false; }, flush: async () => { await arch.salva(S); } };
  return { core, S, I: creaIntegrazioneD1({ S, ses, unisci, url: 'http://d1.local', f, cliente: () => ({ authenticated: true, provaD1: async () => ({ access: 'lts-token-A-0123456789' }) }) }) };
}
T('backup automatico giornaliero: segnato solo dopo backup riuscito e verificato; 503 e 429 lo rinviano al ciclo successivo', async () => {
  const b = await nuovo(), guasto = { backup: [503, 503, 503, 429] }, fx = async (u, i) => { const p = new URL(u).pathname; if (p === '/v1/backup' && i?.method === 'POST' && guasto.backup.length) { const st = guasto.backup.shift(); return new Response(JSON.stringify({ errore: 'prova ' + st }), { status: st, headers: st === 429 ? { 'retry-after': '120' } : {} }); } return b.f(u, i); };
  const A = app(b, fx); await A.core.put([['d1:attivo', true]]); A.S.trips.push({ id: 'V1', uid: U(1), uv: 2, cliente: 'C1', data: '2027-01-05', formato: '40' });
  let r = await A.I.sincronizza(); assert.ok(!r.fermo, JSON.stringify(r)); assert.equal(r.giornaliero?.backup, 'rinviato', JSON.stringify(r.giornaliero)); assert.equal(guasto.backup.length, 1, '503 transitorio ritentato 2 volte'); assert.equal(await A.core.get('d1:giorno'), undefined, 'giorno NON segnato dopo il 503');
  r = await A.I.sincronizza(); assert.equal(r.giornaliero.backup, 'rinviato'); assert.equal(r.giornaliero.ritenta, 120); assert.equal(await A.core.get('d1:giorno'), undefined, 'giorno NON segnato dopo il 429');
  r = await A.I.sincronizza(); assert.equal(r.giornaliero.backup, 'ok'); assert.ok(await A.core.get('d1:giorno'));
  const bk = (await b.db.prepare('SELECT * FROM backup').all()).results; assert.equal(bk.length, 1); assert.equal(bk[0].tipo, 'completo'); assert.ok(bk[0].righe >= 1);
  r = await A.I.sincronizza(); assert.equal(r.giornaliero, undefined, 'una sola volta al giorno'); assert.equal((await b.db.prepare('SELECT COUNT(*) n FROM backup').first('n')), 1);
});
T('integrità del ripristino: blocco alterato rifiutato (stato invariato); catena in uso protetta dalla rotazione dei backup; ripristino completo verificato', async () => {
  const b = await nuovo(), tok = await sessione(b), N = 3000;
  for (let k = 0; k < N; k += 200) assert.equal((await chiama(b, tok, 'POST', '/v1/push', { client: 'pc', opid: 'op-ripristino-' + k, changes: Array.from({ length: 200 }, (_, i) => viaggio(k + i + 1)) })).stato, 200);
  const bk = (await chiama(b, tok, 'POST', '/v1/backup', { completo: true })).json; assert.ok(bk.parti >= 3, 'backup in più parti: ' + bk.parti);
  const prima = JSON.stringify((await chiama(b, tok, 'GET', '/v1/riepilogo')).json);
  // 1. parte alterata dopo la verifica iniziale ⇒ rifiutata, nessuna modifica
  let i = await chiama(b, tok, 'POST', '/v1/ripristino/inizia', { id: bk.id }); assert.equal(i.stato, 200);
  await b.db.prepare("UPDATE backup_parti SET body = json_set(body, '$.r[0].body', json('{\"id\":\"V1\",\"cliente\":\"ALTERATO\"}')) WHERE backup_id = ? AND n = 1").bind(bk.id).run();
  assert.equal((await chiama(b, tok, 'POST', '/v1/ripristino/blocco', { rid: i.json.rid, i: 0 })).stato, 200);
  const x = await chiama(b, tok, 'POST', '/v1/ripristino/blocco', { rid: i.json.rid, i: 1 }); assert.equal(x.stato, 409); assert.match(x.json.errore, /alterata/);
  await chiama(b, tok, 'POST', '/v1/ripristino/annulla', { rid: i.json.rid }); assert.equal(JSON.stringify((await chiama(b, tok, 'GET', '/v1/riepilogo')).json), prima, 'stato invariato');
  assert.equal((await chiama(b, tok, 'GET', `/v1/backup/${bk.id}/verifica`)).stato, 409, 'la verifica della catena rileva l\'alterazione');
  // 2. nuovo backup integro; durante il ripristino 3 backup completi farebbero ruotare la catena: resta protetta
  const bk2 = (await chiama(b, tok, 'POST', '/v1/backup', { completo: true })).json; i = await chiama(b, tok, 'POST', '/v1/ripristino/inizia', { id: bk2.id }); assert.equal(i.stato, 200);
  for (let k = 0; k < 3; k++) assert.equal((await chiama(b, tok, 'POST', '/v1/backup', { completo: true })).stato, 200);
  assert.ok(await b.db.prepare('SELECT COUNT(*) n FROM backup WHERE id = ?').bind(bk2.id).first('n'), 'catena del ripristino in corso conservata');
  for (let n = 0; n < i.json.blocchi; n++) { const r = await chiama(b, tok, 'POST', '/v1/ripristino/blocco', { rid: i.json.rid, i: n }); assert.equal(r.stato, 200, JSON.stringify(r.json)); assert.ok(r.q <= 50); }
  const c = await chiama(b, tok, 'POST', '/v1/ripristino/convalida', { rid: i.json.rid }); assert.equal(c.stato, 200, JSON.stringify(c.json)); assert.ok(c.q <= 50, 'query ' + c.q);
  assert.equal(JSON.stringify(c.json.riepilogo), prima, 'contenuto ripristinato identico all\'originale (somme per tabella)');
  const ok = await chiama(b, tok, 'POST', '/v1/backup', {}); assert.equal(ok.stato, 200); assert.ok(ok.q <= 50);
});
T('risposta persa: convalida del ripristino, backup e login ritentati restituiscono l\'esito originale verificabile senza duplicare operazioni', async () => {
  const b = await nuovo(), perdi = new Set(), visti = [];
  const fx = async (u, i) => { const p = new URL(u).pathname; visti.push(p); const r = await b.f(u, i); if (perdi.delete(p)) throw new Error('risposta persa: ' + p); return r; };
  const tr = httpTrasporto('http://d1.local', { credenziale: async () => ({ access: 'lts-token-A-0123456789' }), attesa: async () => {} }, fx);
  // login: risposta persa ⇒ nuovo accesso; la sessione orfana non è mai stata consegnata e scade; nessun dato toccato
  perdi.add('/v1/auth/login'); for (let k = 0; k < 1600; k += 200) assert.equal((await tr.push({ client: 'pc', opid: 'op-persa-' + k, changes: Array.from({ length: 200 }, (_, i) => viaggio(k + i + 1)) })).stato, 200);
  assert.equal(visti.filter(p => p === '/v1/auth/login').length, 2); assert.equal(await b.db.prepare('SELECT COUNT(*) n FROM sessioni').first('n'), 2); assert.equal(await b.db.prepare('SELECT COUNT(*) n FROM viaggi').first('n'), 1600, 'nessun duplicato');
  // backup completo: risposta persa ⇒ stesso backup, nessun secondo backup
  perdi.add('/v1/backup'); const bk = await tr.backup(true); assert.equal(bk.stato, 200); assert.equal(bk.json.replay, true); assert.equal(visti.filter(p => p === '/v1/backup').length, 2);
  assert.equal(await b.db.prepare('SELECT COUNT(*) n FROM backup').first('n'), 1, 'un solo backup'); assert.equal((await tr.verificaBackup(bk.json.id)).json.sum, bk.json.sum);
  const atteso = (await tr.riepilogo()).json;
  await tr.push({ client: 'pc', opid: 'op-persa-dopo', changes: [{ ...viaggio(1), base: 1, body: { ...viaggio(1).body, cliente: 'MODIFICATO' } }] });
  // convalida: applicata sul server, risposta persa ⇒ esito originale, nessun secondo backup di sicurezza né seconda applicazione
  perdi.add('/v1/ripristino/convalida'); const c = await tr.ripristina(bk.json.id); assert.equal(c.stato, 200, JSON.stringify(c.json)); assert.equal(c.json.replay, true);
  assert.equal(visti.filter(p => p === '/v1/ripristino/convalida').length, 2); assert.deepEqual(Object.keys(c.json.riepilogo).map(t => c.json.riepilogo[t].n), Object.keys(atteso).map(t => atteso[t].n)); assert.equal(JSON.parse(await b.db.prepare('SELECT body FROM viaggi WHERE uid LIKE ?').bind('%|' + U(1)).first('body')).cliente, 'C1', 'contenuto del backup ripristinato');
  assert.deepEqual((await tr.riepilogo()).json, c.json.riepilogo, 'esito verificabile sullo stato del server'); assert.ok(c.json.applicate['up:viaggi'] >= 1, JSON.stringify(c.json.applicate));
  assert.equal(await b.db.prepare("SELECT COUNT(*) n FROM backup WHERE motivo = 'prima-ripristino'").first('n'), 1, 'un solo backup di sicurezza');
  const rev = await b.db.prepare("SELECT rev FROM viaggi WHERE uid LIKE ?").bind('%|' + U(1)).first('rev'); assert.equal(rev, 3, 'riga applicata una sola volta');
  // terzo tentativo esplicito: stesso esito, nessuna scrittura
  const again = await chiama(b, await sessione(b), 'POST', '/v1/ripristino/convalida', { rid: c.json.rid });
  assert.equal(again.stato, 200); assert.deepEqual(again.json, { ...c.json }, 'stesso esito originale');
  assert.equal(await b.db.prepare("SELECT COUNT(*) n FROM backup WHERE motivo = 'prima-ripristino'").first('n'), 1); assert.equal(await b.db.prepare("SELECT rev FROM viaggi WHERE uid LIKE ?").bind('%|' + U(1)).first('rev'), 3, 'nessuna nuova applicazione');
});
