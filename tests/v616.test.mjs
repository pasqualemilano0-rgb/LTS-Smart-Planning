import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { banco, haMiniflare, U } from './d1-sim.mjs';
import { memCore, Archivio } from '../core60.mjs';
import { unisci, ripristina } from '../lavoro.js';
import { creaIntegrazioneD1 } from '../d1/integrazione.mjs';
/** V6.1.6 — controprove permanenti dell'audit V6.1.5: sincronizzazioni interrotte da un guasto dell'archivio, nessun invio di dati non salvati, riconciliazione della configurazione per campo. */
const aperti = []; after(async () => { for (const b of aperti) await b.chiudi(); });
/** Controprove OBBLIGATORIE: mai saltate; senza Miniflare falliscono. */
const T = (n, f) => test(n, { timeout: 120000 }, async () => { assert.ok(haMiniflare, 'Miniflare obbligatorio per le controprove V6.1.6'); await f(); }), nuovo = async o => { const b = await banco(o); aperti.push(b); return b; };
const S0 = () => ({ trips: [], sospesi: [], drivers: [{ id: 'D1', nome: 'Autista Uno' }], locations: [{ id: 'L1', nome: 'Porto', tipo: 'porto' }], tt: { L1: { L1: 0 } }, locks: {}, cfg: {}, tomb: {}, seq: 1, assign: {} });
/** App simulata con la STESSA integrazione dell'interfaccia; la sessione riproduce il blocco di sessione60 (un salvataggio fallito blocca). */
function app(b, { utente = 'A', profilo = 'a', f = b.f, m } = {}) {
  const core = memCore(m), S = S0(), arch = new Archivio(core, { writer: 'app-' + Math.random() }); arch.attacca(S); arch.mem = 'reale-' + profilo; const st = { profilo, bloccato: '' };
  const ses = { core, archivio: arch, st, blocca: m => { st.bloccato ||= m; return false; }, flush: async () => { if (st.bloccato) return; try { await arch.salva(S); } catch (e) { ses.blocca('salvataggio: ' + e.message); } } };
  const I = creaIntegrazioneD1({ S, ses, unisci, url: 'http://d1.local', f, cliente: () => ({ authenticated: true, provaD1: async () => ({ access: 'lts-token-' + utente + '-0123456789' }) }) });
  return { core, S, arch, st, I, ses, viaggio: n => { const t = { id: 'V' + n, uid: U(n), uv: 2, cliente: 'C' + n, data: '2027-01-05', formato: '40', mod: new Date().toISOString() }; S.trips.push(t); return t; } };
}
const guasta = core => { core.tx = core.put = core.del = async () => { throw new Error('guasto IndexedDB simulato'); }; };
const spia = b => { const r = { tutte: [], dopo: null, hook: null }; r.f = async (u, i) => { const x = { p: new URL(u).pathname, body: String(i?.body ?? '') }; r.tutte.push(x); await r.hook?.(x); return b.f(u, i); }; return r; };

T('controprova 2a: guasto IndexedDB al salvataggio che apre la sincronizzazione — nessun invio, i dati non salvati non partono mai', async () => {
  const b = await nuovo({ profili: ['a'] }), rete = spia(b), P = app(b, { f: rete.f }); await P.core.put([['d1:attivo', true]]); P.viaggio(1);
  assert.ok(!(await P.I.sincronizza()).fermo); const n0 = rete.tutte.length;
  P.viaggio(9); guasta(P.core); const r = await P.I.sincronizza();
  assert.ok(P.st.bloccato, 'archivio bloccato'); assert.ok(r.fermo, JSON.stringify(r)); assert.equal(rete.tutte.length, n0, 'nessuna richiesta dopo il guasto: ' + JSON.stringify(rete.tutte.slice(n0).map(x => x.p)));
  assert.ok(!rete.tutte.some(x => x.body.includes(U(9))), 'il viaggio non salvato non è mai inviato'); assert.equal(await b.db.prepare('SELECT COUNT(*) n FROM viaggi WHERE uid LIKE ?').bind('%' + U(9)).first('n'), 0);
});
T('controprova 2b: guasto durante una sincronizzazione già avviata — interrotta subito, nessun dato non salvato inviato', async () => {
  const b = await nuovo({ profili: ['a'] }), rete = spia(b), P = app(b, { f: rete.f }); await P.core.put([['d1:attivo', true]]); P.viaggio(1);
  assert.ok(!(await P.I.sincronizza()).fermo); P.viaggio(2); await P.ses.flush();
  // un secondo dispositivo scrive, così la ricezione deve salvare localmente
  const Q = app(b); await Q.core.put([['d1:attivo', true]]); Q.viaggio(3); assert.ok(!(await Q.I.sincronizza()).fermo);
  let al = -1; rete.hook = async x => { if (al < 0 && x.p.includes('pull')) { al = rete.tutte.length; P.viaggio(10); guasta(P.core); } };
  const r = await P.I.sincronizza(); assert.ok(al > 0, 'guasto iniettato'); assert.ok(r.fermo, JSON.stringify(r)); assert.ok(P.st.bloccato, 'archivio bloccato dal guasto in ricezione');
  assert.deepEqual(rete.tutte.slice(al).map(x => x.p), [], 'nessuna richiesta dopo il guasto'); assert.ok(!rete.tutte.some(x => x.body.includes(U(10))), 'mai inviato');
  assert.equal(await P.I.sincronizza().then(x => x.fermo), 'archivio-bloccato');
});
T('controprova 2c: dati modificati in memoria ma non ancora salvati durante la sincronizzazione — inviato solo lo stato salvato', async () => {
  const b = await nuovo({ profili: ['a'] }), rete = spia(b), P = app(b, { f: rete.f }); await P.core.put([['d1:attivo', true]]); P.viaggio(1);
  let fatto = false; rete.hook = async x => { if (!fatto && x.p.includes('pull')) { fatto = true; P.viaggio(11); } };
  assert.ok(!(await P.I.sincronizza()).fermo); assert.ok(fatto);
  const salvato = (await P.core.get('w:state'))?.trips?.some(t => t.uid === U(11)), inviato = rete.tutte.some(x => x.p === '/v1/push' && x.body.includes(U(11)));
  assert.ok(!inviato || salvato, 'inviato solo se già salvato nell\'archivio locale');
});
T('controprova 3: modifiche concorrenti a campi indipendenti della configurazione — nessuna perdita (schede e dispositivi)', async () => {
  // due schede sullo stesso archivio
  const core = memCore(), A = { ...S0(), cfg: { targetDay: 40, drivers: 25, weights: { econ: 1, hours: 1 } } }, B = structuredClone(A), aA = new Archivio(core, { writer: 'A' }), aB = new Archivio(core, { writer: 'B' }); aA.attacca(A); aB.attacca(B);
  assert.ok((await aA.salva(A)).ok); await aB.leggi(); Object.assign(B, structuredClone({ ...A, cfg: A.cfg }));
  A.cfg.targetDay = 50; A.cfg.weights.econ = 3; B.cfg.drivers = 30; B.cfg.weights.hours = 2;
  assert.ok((await aA.salva(A)).ok); assert.ok((await aB.salva(B)).ok); await aA.aggiorna(A);
  const atteso = { targetDay: 50, drivers: 30, weights: { econ: 3, hours: 2 } }, salvato = (await core.get('w:state')).cfg;
  for (const [n, c] of [['archivio', salvato], ['scheda A', A.cfg], ['scheda B', B.cfg]]) assert.deepEqual({ targetDay: c.targetDay, drivers: c.drivers, weights: c.weights }, atteso, n);
  // due dispositivi via D1
  const b = await nuovo({ profili: ['a'] }), P = app(b), Q = app(b); for (const d of [P, Q]) await d.core.put([['d1:attivo', true]]);
  P.S.cfg = { targetDay: 40, drivers: 25, weights: { econ: 1, hours: 1 } }; assert.ok(!(await P.I.sincronizza()).fermo); assert.ok(!(await Q.I.sincronizza()).fermo); assert.equal(Q.S.cfg.targetDay, 40);
  P.S.cfg.targetDay = 50; P.S.cfg.weights.econ = 3; Q.S.cfg.drivers = 30; Q.S.cfg.weights.hours = 2;
  for (const d of [P, Q, P, Q]) { const r = await d.I.sincronizza(); assert.ok(!r.fermo, JSON.stringify(r)); }
  const srv = JSON.parse((await b.db.prepare("SELECT body FROM config WHERE id LIKE '%cfg'").first())?.body ?? 'null');
  for (const [n, c] of [['server', srv], ['PC', P.S.cfg], ['smartphone', Q.S.cfg]]) assert.deepEqual({ targetDay: c?.targetDay, drivers: c?.drivers, weights: c?.weights }, atteso, n);
});

/** V6.1.7 — HTTP 409 su invii realmente simultanei: revisione e configurazione comune conservate, campi indipendenti riconciliati, convergenza dopo riavvio. */
const CFG0 = { targetDay: 40, drivers: 25, maxDrive: 540, weights: { econ: 1, hours: 1, wait: 0.3 } };
/** Cancello: quando è armato trattiene i push dei dispositivi finché sono arrivati tutti, poi li rilascia nell'ordine scelto (invii simultanei, ordine di arrivo controllato). */
function cancello(b) {
  const g = { armato: 0, ordine: [], attesa: [], n409: 0 }, conta = r => { if (r.status === 409) g.n409++; return r; };
  g.f = nome => async (u, i) => {
    if (g.armato && new URL(u).pathname === '/v1/push' && !g.attesa.some(a => a.nome === nome)) {
      await new Promise(r => { g.attesa.push({ nome, r }); if (g.attesa.length === g.armato) { g.armato = 0; (async () => { for (const o of g.ordine) { g.attesa.find(a => a.nome === o).r(); await new Promise(z => setTimeout(z, 80)); } })(); } });
    }
    return conta(await b.f(u, i));
  };
  g.arma = ordine => { g.armato = ordine.length; g.ordine = ordine; g.attesa = []; };
  return g;
}
const dispositivi = async (b, g, nomi) => { const D = nomi.map(nome => Object.assign(app(b, { f: g.f(nome) }), { nome })); for (const d of D) await d.core.put([['d1:attivo', true]]); D[0].S.cfg = structuredClone(CFG0); for (const d of [...D, ...D]) assert.ok(!(await d.I.sincronizza()).fermo); for (const d of D) assert.deepEqual(d.S.cfg, CFG0, 'configurazione comune ' + d.nome); return D; };
const riavvia = async (b, d) => { const R = Object.assign(app(b, { m: d.core.m }), { nome: d.nome + ' (riavviato)' }), s = await R.arch.leggi(); if (s) ripristina(R.S, s); return R; };
const cfgSrv = async b => JSON.parse((await b.db.prepare("SELECT body FROM config WHERE id LIKE '%cfg'").first()).body);
const vista = c => ({ targetDay: c?.targetDay, drivers: c?.drivers, maxDrive: c?.maxDrive, weights: c?.weights });
async function converge(b, D, atteso) {
  for (let g = 0; g < 2; g++) for (const d of D) { const r = await d.I.sincronizza(); assert.ok(!r.fermo, d.nome + ' ' + JSON.stringify(r).slice(0, 300)); }
  assert.deepEqual(vista(await cfgSrv(b)), atteso, 'server');
  for (const d of D) { assert.deepEqual(vista(d.S.cfg), atteso, d.nome); assert.deepEqual(vista((await d.core.get('w:state')).cfg), atteso, d.nome + ' archivio locale'); }
  const R = []; for (const d of D) R.push(await riavvia(b, d)); for (const d of R) { const r = await d.I.sincronizza(); assert.ok(!r.fermo, JSON.stringify(r).slice(0, 300)); }
  assert.deepEqual(vista(await cfgSrv(b)), atteso, 'server dopo il riavvio'); for (const d of R) assert.deepEqual(vista(d.S.cfg), atteso, d.nome);
  const sc = []; for (const d of R) for (const [k, v] of d.core.m) if (k.endsWith(':d:scarti')) sc.push(...v); assert.deepEqual(sc, [], 'nessuna modifica scartata');
}
for (const ordine of [['PC', 'Tel'], ['Tel', 'PC']]) T(`controprova V6.1.6→V6.1.7 (permanente): invii SIMULTANEI con HTTP 409, arrivo ${ordine.join(' prima di ')} — campi indipendenti riconciliati, convergenza di server, PC e smartphone dopo riavvio`, async () => {
  const b = await nuovo({ profili: ['a'] }), g = cancello(b), [P, Q] = await dispositivi(b, g, ['PC', 'Tel']);
  P.S.cfg.targetDay = 50; P.S.cfg.weights.econ = 3; Q.S.cfg.drivers = 30; Q.S.cfg.weights.hours = 2;
  g.arma(ordine); const rs = await Promise.all([P.I.sincronizza(), Q.I.sincronizza()]); for (const r of rs) assert.ok(!r.fermo, JSON.stringify(r).slice(0, 300));
  assert.ok(g.n409 >= 1, 'HTTP 409 realmente prodotto');
  await converge(b, [P, Q], { targetDay: 50, drivers: 30, maxDrive: 540, weights: { econ: 3, hours: 2, wait: 0.3 } });
});
T('controprova V6.1.7 (permanente): conflitti 409 ripetuti fra tre dispositivi per più giri, con riavvio finale — nessun campo indipendente perso', async () => {
  const b = await nuovo({ profili: ['a'] }), g = cancello(b), D = await dispositivi(b, g, ['PC', 'Tel', 'Tab']), atteso = structuredClone(CFG0); g.n409 = 0;
  const campi = { PC: ['targetDay', 'w:econ'], Tel: ['drivers', 'w:hours'], Tab: ['maxDrive', 'w:wait'] };
  for (let giro = 1; giro <= 4; giro++) {
    for (const d of D) for (const c of campi[d.nome]) { const v = giro * 10 + D.indexOf(d); if (c.startsWith('w:')) { d.S.cfg.weights[c.slice(2)] = v; atteso.weights[c.slice(2)] = v; } else { d.S.cfg[c] = v; atteso[c] = v; } }
    const ordine = giro % 2 ? ['PC', 'Tel', 'Tab'] : ['Tab', 'Tel', 'PC']; g.arma(ordine);
    const rs = await Promise.all(D.map(d => d.I.sincronizza())); for (const r of rs) assert.ok(!r.fermo, JSON.stringify(r).slice(0, 300));
  }
  assert.ok(g.n409 >= 8, 'conflitti 409 ripetuti realmente prodotti: ' + g.n409);
  await converge(b, D, atteso);
});
