import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { banco, haMiniflare } from './d1-sim.mjs';
/** V6.1.2 — collaudo di 365 giorni di operatività: 3 dispositivi concorrenti sullo stesso utente/profilo, ~52 viaggi al giorno (≥18.250 in 365 giorni), numerazioni in collisione, aggiornamenti, ~1% di cancellazioni, osservazioni, sincronizzazione quotidiana, backup incrementale e potatura giornalieri, un ripristino a metà percorso. Giorni configurabili con D1_GIORNI (predefinito ridotto per la CI; la prova completa si esegue con D1_GIORNI=365). D1 locale (Miniflare), dati sintetici. */
const GIORNI = +(process.env.D1_GIORNI ?? 20), skip = haMiniflare ? false : 'miniflare assente', aperti = []; after(async () => { for (const b of aperti) await b.chiudi(); });
let seme = 12345; const rnd = () => (seme = (seme * 1664525 + 1013904223) >>> 0) / 2 ** 32, pick = a => a[Math.floor(rnd() * a.length)];
test(`${GIORNI} giorni, 3 dispositivi concorrenti: convergenza, nessuna perdita o duplicato, backup incrementali, potatura, quote`, { skip, timeout: 7200000 }, async () => {
  const b = await banco(); aperti.push(b); const D = ['A', 'B', 'C'].map(n => b.dispositivo(n, { fetch: b.f })), tr = D[0].trasporto, creati = new Set(), eliminati = new Set(), segni = []; let nObs = 0, picco = { l: 0, s: 0 }, tot = { l: 0, s: 0 }, t0 = Date.now(), restaurato = false, maxQ = 0, ultimoBk = null;
  for (const d of D) await d.attiva();
  const sincronizza = async () => { for (const d of D) { await d.salvaLocale(); const r = await d.sync(); assert.ok(!r.fermo && !r.d?.fermo && !r.m?.fermo, JSON.stringify(r).slice(0, 300)); } };
  for (let g = 1; g <= GIORNI; g++) {
    b.conta.l = 0; b.conta.s = 0; await b.db.prepare('DELETE FROM quota').run();
    for (const [i, d] of D.entries()) {
      for (let k = 0; k < (i === 0 ? 18 : 17); k++) { const t = d.crea({ data: '2027-' + String(1 + (g % 12)).padStart(2, '0') + '-' + String(1 + (k % 28)).padStart(2, '0') }); creati.add(t.uid); }
      const recenti = d.S.trips.slice(-150); for (let k = 0; k < 4 && recenti.length; k++) d.modifica(pick(recenti), { stato: 'completato', g });
      if (rnd() < 0.5 && d.S.trips.length > 100) { const t = pick(d.S.trips.slice(0, -60)); eliminati.add(t.uid); d.elimina(t); }
      await d.obs({ id: `o-${d.nome}-${g}`, testo: 'osservazione ' + g, ts: g }); nObs++;
    }
    await sincronizza();
    if (g > 30) await b.db.prepare('UPDATE operazioni SET ts = ? WHERE rowid <= ?').bind('2000-01-01T00:00:00.000Z', segni[g - 31]).run();
    const bk = await tr.backup(); assert.ok(bk.stato === 200 || bk.json?.nessuna_modifica, JSON.stringify(bk.json).slice(0, 200)); if (bk.stato === 200 && bk.json.id) ultimoBk = bk.json;
    assert.equal((await tr.manutenzione()).stato, 200);
    segni.push((await b.db.prepare('SELECT COALESCE(MAX(rowid),0) m FROM operazioni').first()).m);
    if (!restaurato && g === Math.ceil(GIORNI / 2) && ultimoBk) { restaurato = true; await sincronizza(); await sincronizza(); const bkp = (await tr.backup(true)).json; const prima = JSON.stringify((await tr.riepilogo()).json.viaggi); const r = await tr.ripristina(bkp.id); assert.equal(r.stato, 200, JSON.stringify(r.json)); assert.equal(JSON.stringify((await tr.riepilogo()).json.viaggi), prima, 'ripristino di un backup aggiornato: nessuna variazione dei viaggi'); await sincronizza(); await sincronizza(); }
    maxQ = Math.max(maxQ, ...Object.values((await tr.quota()).json?.percentuali ?? {})); picco = { l: Math.max(picco.l, b.conta.l), s: Math.max(picco.s, b.conta.s) }; tot.l += b.conta.l; tot.s += b.conta.s;
    if (g % (+process.env.D1_LOG || 30) === 0) console.log(`# giorno ${g}/${GIORNI}: viaggi creati ${creati.size}, ${((Date.now() - t0) / 1000).toFixed(0)} s, righe letti/scritte oggi ${b.conta.l}/${b.conta.s}`);
  }
  await sincronizza(); await sincronizza(); await sincronizza();
  const uidSrv = new Set((await b.db.prepare("SELECT uid FROM viaggi WHERE eliminato = 0").all()).results.map(r => r.uid.split('|').pop())), nSrv = uidSrv.size;
  for (const d of D) { assert.equal(d.S.trips.length, nSrv, `dispositivo ${d.nome}: stesso numero di viaggi del server`); assert.deepEqual([...d.S.trips.map(t => t.uid)].sort(), [...uidSrv].sort()); assert.equal(new Set(d.S.trips.map(t => t.id)).size, d.S.trips.length, 'numeri univoci'); }
  assert.equal(nSrv, creati.size - [...eliminati].filter(u => creati.has(u)).length, 'nessun viaggio perso né duplicato; nessuna cancellazione annullata');
  for (const u of eliminati) assert.ok(!uidSrv.has(u), 'cancellato resta cancellato');
  if (GIORNI >= 365) assert.ok(creati.size >= 18250, 'almeno 18.250 viaggi creati');
  const ob = (await b.db.prepare("SELECT COUNT(*) n FROM osservazioni WHERE eliminato = 0").first()).n; assert.equal(ob, nObs, 'osservazioni complete');
  const ops = (await b.db.prepare('SELECT COUNT(*) n FROM operazioni').first()).n, reg = (await b.db.prepare('SELECT COUNT(*) n FROM registro').first()).n, vivi = (await b.db.prepare('SELECT COUNT(*) n FROM viaggi').first()).n;
  assert.ok(reg < vivi * 3 + 500, `registro potato (${reg} voci, ${vivi} viaggi)`); assert.ok(ops <= segni[segni.length - 1] - (segni[Math.max(0, segni.length - 32)] ?? 0) + 200, `operazioni potate (${ops})`);
  assert.ok(picco.l < 4_500_000 && picco.s < 90_000 && maxQ < 0.9, `quota giornaliera D1 gratuita rispettata (picco letti/scritti ${picco.l}/${picco.s}, percentuale massima ${maxQ})`);
  console.log(`# RISULTATO ${GIORNI} giorni: viaggi creati ${creati.size}, cancellati ${eliminati.size}, vivi ${nSrv}, osservazioni ${ob}, registro ${reg}, operazioni ${ops}; picco giornaliero righe letti/scritte ${picco.l}/${picco.s}, media ${Math.round(tot.l / GIORNI)}/${Math.round(tot.s / GIORNI)}; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
});
