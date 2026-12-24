/** LTS Smart Planning V6.9 — operatività condivisa: gestione dello spazio (responsabile) e postazione piazzale senza account LTS.
 *  DISATTIVATA finché D1_URL è vuoto: nessuna richiesta di rete. Permessi applicati dal server (ruoli, allowlist, impegni); questa interfaccia non è un controllo di sicurezza. */
import { httpTrasporto } from './d1/client.mjs';
import { D1_URL } from './d1/integrazione.mjs';
import { validateIso6346 } from './containers.js';
import { idbCore } from './core60.mjs';

export const EVENTI69 = [['arrivo', 'Arrivo'], ['sgancio', 'Sgancio'], ['aggancio', 'Aggancio (conferma fisica)'], ['disponibile', 'Disponibile'], ['attesa', 'In attesa'], ['consegna', 'Consegna'], ['pronto_rimorchio', 'Pronto su rimorchio (conferma fisica)']];
const FISICA = new Set(['aggancio', 'pronto_rimorchio']), K_SEG = 'x:postazione69', SPAZIO = 'lts';
const impronta = async seg => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('postazione69|' + seg)))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const RUOLI = [['admin', 'Responsabile'], ['programmatore', 'Programmatore'], ['piazzale', 'Piazzale']];

/** Evento di piazzale valido per il server (stesse regole), altrimenti messaggio d'errore. */
export function evento69({ tipo, container, sede = '', conferma = false }, ts = new Date().toISOString()) {
  const v = validateIso6346(container), c = v.numero;
  if (!EVENTI69.some(([k]) => k === tipo)) return { errore: 'Scegli l’evento.' };
  if (!v.ok) return { errore: 'Numero container non valido: ' + v.motivo + '.' };
  if (FISICA.has(tipo) && !conferma) return { errore: 'Serve la conferma fisica sul posto.' };
  const s = String(sede ?? '').trim().slice(0, 80);
  return { body: { tipo, container: c, ts, origine: 'reale', ...(conferma ? { conferma: true } : {}), ...(s ? { sede: s } : {}) } };
}

/** Archivio del DISPOSITIVO (non dell'account): coda e rifiuti della postazione sopravvivono a ricarica, uscita e cambio account LTS e restano fino a risoluzione esplicita. */
let dispositivo = null; const archivioDispositivo = () => (dispositivo ??= idbCore('lts-sp-postazione69'));
export function creaCondiviso({ core = archivioDispositivo, cliente, url = D1_URL, f = (...a) => fetch(...a), uuid = () => crypto.randomUUID() }) {
  let gest = null, membri = null, nuovo = null, eventi = [], pendenti = [], msg = '', occupato = false, pronto = false; const pz = new Map(), esiti = new Map();
  const trG = () => (gest ??= httpTrasporto(url, { credenziale: () => cliente().provaD1(), spazio: SPAZIO }, f));
  /** Identità della postazione = codice (spazio + impronta): coda, rifiuti e trasporto sono suoi. Cambio codice o «Dimentica» non riattribuiscono mai eventi a un'altra postazione. */
  async function identita(seg = null) {
    seg ??= (await core().get(K_SEG)) ?? null; if (!seg) return null; if (pz.has(seg)) return pz.get(seg);
    const id = SPAZIO + ':' + (await impronta(seg)), x = { id, kQ: 'x:postazione69:coda:' + id, kS: 'x:postazione69:rifiuti:' + id, tr: httpTrasporto(url, { postazione: async () => seg }, f) };
    pz.set(seg, x); return x;
  }
  const errore = r => (r.stato === 0 ? 'rete assente' : r.stato === 401 || r.stato === 403 ? 'postazione revocata o non abilitata' : r.json?.errore ?? 'errore ' + r.stato);
  /** Coda persistente e idempotente (stesso opid ⇒ nessun doppione). 200 ⇒ registrato; 400/409/422 ⇒ rifiutato e conservato tra i rifiuti (recuperabile); altro ⇒ resta in coda. */
  async function invia(I) {
    I ??= await identita(); if (!I) return;
    for (const op of (await core().get(I.kQ)) ?? []) {
      const r = await I.tr.push(op);
      if (![200, 400, 409, 422].includes(r.stato)) { for (const o of (await core().get(I.kQ)) ?? []) esiti.set(o.opid, 'in coda: ' + errore(r)); break; }
      const rifiuto = r.stato !== 200 && { ...op, motivo: errore(r).slice(0, 160), il: new Date().toISOString() };
      await core().tx([I.kQ, I.kS], c => [[I.kQ, (c[I.kQ] ?? []).filter(x => x.opid !== op.opid)], ...(rifiuto ? [[I.kS, [...(c[I.kS] ?? []).filter(x => x.opid !== op.opid), rifiuto]]] : [])]);
      esiti.set(op.opid, rifiuto ? 'rifiutato: ' + rifiuto.motivo : 'registrato');
    }
    await stato(I);
  }
  async function stato(I) { I ??= await identita(); pendenti = !I ? [] : [...((await core().get(I.kQ)) ?? []).map(o => ({ ...o, esito: esiti.get(o.opid) ?? 'in coda' })), ...((await core().get(I.kS)) ?? []).map(o => ({ ...o, esito: 'rifiutato: ' + o.motivo, rifiutato: true }))]; }
  async function registra(dati) {
    const e = evento69(dati); if (e.errore) return e.errore; const I = await identita(); if (!I) return 'Abilita prima questo dispositivo con il codice della postazione.';
    const opid = 'pz-' + uuid(); await core().tx([I.kQ], c => [[I.kQ, [...(c[I.kQ] ?? []), { client: 'postazione', opid, changes: [{ t: 'osservazioni', k: 'ev-' + uuid(), op: 'put', base: 0, body: e.body }] }]]]);
    await invia(I); await elenca(I); const x = esiti.get(opid) ?? 'in coda';
    return x === 'registrato' ? 'Evento registrato.' : x.startsWith('rifiutato') ? 'Evento NON registrato, ' + x + '. Conservato tra i rifiutati: puoi riproporlo o eliminarlo.' : 'Evento ' + x + '. Nessun evento perso: sarà inviato al ritorno della rete.';
  }
  /** Rifiuto recuperabile: riproposto con un nuovo opid (stesso evento, stessa chiave ⇒ mai doppio) oppure eliminato su scelta esplicita. */
  async function rifiuto(opid, riproponi) {
    const I = await identita(); if (!I) return; await core().tx([I.kQ, I.kS], c => { const x = (c[I.kS] ?? []).find(o => o.opid === opid); if (!x) return null; const { motivo, il, ...op } = x; return [[I.kS, (c[I.kS] ?? []).filter(o => o.opid !== opid)], ...(riproponi ? [[I.kQ, [...(c[I.kQ] ?? []), { ...op, opid: 'pz-' + uuid() }]]] : [])]; });
    if (riproponi) await invia(I); else await stato(I);
  }
  async function elenca(I) { I ??= await identita(); if (!I) return { stato: 0 }; let r = await I.tr.pull(0, 20, 'm', true); if (r.stato !== 200) return r; let ultime = r.json.righe.map(x => x.body).filter(b => b?.tipo).slice(-20); /* Worker precedente: completa le pagine senza pubblicare un risultato parziale. */ while (!r.json.recenti && r.json.altri) { const seq = r.json.seq; r = await I.tr.pull(seq, 200, 'm'); if (r.stato !== 200) return r; if (r.json.seq <= seq) return { stato: 500, json: { errore: 'cursore eventi non avanzato' } }; ultime = [...ultime, ...r.json.righe.map(x => x.body).filter(b => b?.tipo)].slice(-20); } eventi = ultime.reverse(); return r; }
  const sezioneGestione = () => !membri ? '' : `<table class="tbl"><thead><tr><th>Membro</th><th>Ruolo</th><th></th></tr></thead><tbody>${membri.map(m => `<tr><td>${esc(m.nome || m.id.slice(0, 8))}${m.postazione ? ' · postazione' : ''}</td><td>${m.attivo ? `<select data-ruolo="${esc(m.id)}">${RUOLI.filter(([k]) => !m.postazione || k === 'piazzale').map(([k, l]) => `<option value="${k}"${k === m.ruolo ? ' selected' : ''}>${l}</option>`).join('')}</select>` : 'revocato'}</td><td>${m.attivo ? `<button class="btn alt" type="button" data-revoca="${esc(m.id)}">Revoca</button>` : ''}</td></tr>`).join('')}</tbody></table>
    <div class="row"><input id="c69-pnome" maxlength="60" placeholder="Nome postazione (es. Piazzale Nord)"><button class="btn" type="button" id="c69-pnuova">Nuova postazione piazzale</button></div>
    ${nuovo ? `<p class="note" role="status">Codice della postazione «${esc(nuovo.nome)}» (mostrato una sola volta, da inserire sul dispositivo del piazzale): <code id="c69-codice">${esc(nuovo.segreto)}</code></p>` : ''}`;
  const carta = () => `<section class="card" id="c69"><h2>Operatività condivisa</h2>
    <p class="note">Spazio operativo condiviso tra PC, smartphone e piazzale con ruoli verificati dal server. ${url ? '' : '<b>Non attivo</b>: D1 non è configurato in questa installazione (nessuna richiesta di rete).'}</p>
    <h3>Responsabile</h3><div class="row"><button class="btn alt" type="button" id="c69-gest"${url ? '' : ' disabled'}>Gestisci membri e postazioni</button></div><div id="c69-g">${sezioneGestione()}</div>
    <h3>Postazione piazzale</h3><p class="note">Senza account LTS: il responsabile crea la postazione e consegna il codice. Registra solo eventi confermati con numero container; nessun compenso visibile.</p>
    <div class="row"><input id="c69-seg" maxlength="64" placeholder="Codice postazione" autocomplete="off"${url ? '' : ' disabled'}><button class="btn alt" type="button" id="c69-salva"${url ? '' : ' disabled'}>Abilita questo dispositivo</button><button class="btn alt" type="button" id="c69-oblio"${url ? '' : ' disabled'}>Dimentica</button></div>
    <form id="c69-ev" class="row"><select name="tipo" aria-label="Evento">${EVENTI69.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><input name="container" placeholder="Container (es. MSCU1234567)" maxlength="13" autocapitalize="characters" required><input name="sede" placeholder="Sede (facoltativa)" maxlength="80"><label><input type="checkbox" name="conferma"> Confermo sul posto</label><button class="btn" type="submit"${url ? '' : ' disabled'}>Registra evento</button></form>
    ${pendenti.length ? `<ul id="c69-pend">${pendenti.map(o => { const b = o.changes[0].body; return `<li>${esc(b.ts.slice(0, 16).replace('T', ' '))} · ${esc(EVENTI69.find(([k]) => k === b.tipo)?.[1] ?? b.tipo)} · ${esc(b.container)} — <b>${esc(o.esito)}</b>${o.rifiutato ? ` <button class="btn alt" type="button" data-ripr="${esc(o.opid)}">Riproponi</button> <button class="btn alt" type="button" data-elim="${esc(o.opid)}">Elimina</button>` : ''}</li>`; }).join('')}</ul>` : ''}
    <ul id="c69-lista">${eventi.map(e => `<li>${esc(e.ts?.slice(0, 16).replace('T', ' '))} · ${esc(EVENTI69.find(([k]) => k === e.tipo)?.[1] ?? e.tipo)} · ${esc(e.container)}${e.sede ? ' · ' + esc(e.sede) : ''}</li>`).join('')}</ul>
    <p class="note" id="c69-msg" role="status">${esc(msg)}</p></section>`;
  async function lega() {
    const q = s => document.querySelector(s); if (!q('#c69') || !url) return;
    const ridisegna = () => { const v = q('#c69'); if (v) v.outerHTML = carta(); lega(); };
    const az = fn => async e => { e?.preventDefault?.(); if (occupato) return; occupato = true; q('#c69')?.setAttribute('aria-busy', 'true'); try { msg = (await fn(e)) ?? msg; } catch (x) { msg = 'Errore: ' + String(x?.message ?? x).slice(0, 120); } finally { occupato = false; } ridisegna(); };
    const carica = async () => { const r = await trG().spazio('GET'); if (r.stato !== 200) { membri = null; return r.stato === 403 ? 'Solo il responsabile dello spazio gestisce membri e postazioni.' : 'Gestione non disponibile: ' + errore(r); } membri = r.json.membri; return ''; };
    q('#c69-gest').onclick = az(carica);
    q('#c69-pnuova') && (q('#c69-pnuova').onclick = az(async () => { const nome = q('#c69-pnome').value.trim(); const r = await trG().spazio('POST', '/postazione', { nome }); if (r.stato !== 200) return errore(r); nuovo = { nome, segreto: r.json.segreto }; await carica(); return 'Postazione creata.'; }));
    document.querySelectorAll('#c69 [data-ruolo]').forEach(s => (s.onchange = az(async () => { const r = await trG().spazio('POST', '/ruolo', { utente: s.dataset.ruolo, ruolo: s.value }); if (r.stato !== 200) return errore(r); await carica(); return 'Ruolo aggiornato: le sessioni aperte con il ruolo precedente sono chiuse.'; })));
    document.querySelectorAll('#c69 [data-revoca]').forEach(b => (b.onclick = az(async () => { const r = await trG().spazio('POST', '/ruolo', { utente: b.dataset.revoca, ruolo: null }); if (r.stato !== 200) return errore(r); await carica(); return 'Accesso revocato immediatamente.'; })));
    q('#c69-salva').onclick = az(async () => { const v = q('#c69-seg').value.trim().toLowerCase(); if (!/^[a-f0-9]{64}$/.test(v)) return 'Codice postazione non valido.'; await core().put([[K_SEG, v]]); const I = await identita(v); await invia(I); const r = await elenca(I); return r.stato === 200 ? 'Dispositivo abilitato come postazione piazzale.' : 'Codice non accettato: ' + errore(r); });
    q('#c69-oblio').onclick = az(async () => { const I = await identita(); await I?.tr.esci(); await core().del(K_SEG); eventi = []; const n = pendenti.length; pendenti = []; return 'Postazione dimenticata su questo dispositivo.' + (n ? ` ${n} eventi non inviati restano conservati per quella postazione: reinserendo lo stesso codice saranno inviati, mai con un altro codice.` : ''); });
    document.querySelectorAll('#c69 [data-ripr]').forEach(b => (b.onclick = az(async () => { await rifiuto(b.dataset.ripr, true); return 'Evento riproposto: vedi l’esito nell’elenco.'; })));
    document.querySelectorAll('#c69 [data-elim]').forEach(b => (b.onclick = az(async () => { await rifiuto(b.dataset.elim, false); return 'Evento rifiutato eliminato da questo dispositivo.'; })));
    /** All'apertura (anche dopo una ricarica): coda in sospeso inviata ed eventi recenti mostrati, una sola volta. */
    if (!pronto) { pronto = true; identita().then(I => I && az(async () => { await invia(I); await elenca(I); })()).catch(() => {}); }
    q('#c69-ev').onsubmit = az(async () => { const d = Object.fromEntries(new FormData(q('#c69-ev'))); return registra({ ...d, conferma: d.conferma === 'on' }); });
  }
  if (typeof addEventListener === 'function' && url) addEventListener('online', async () => { try { const I = await identita(); if (!I) return; await invia(I); await elenca(I); } catch {} /* Solo coda ed elenco: il modulo in compilazione e i comandi restano disponibili. */ const v = typeof document !== 'undefined' && document.querySelector('#c69'); if (!v || occupato) return; const n = document.createElement('div'); n.innerHTML = carta(); v.querySelector('#c69-pend')?.remove(); v.querySelector('#c69-lista').replaceWith(...n.querySelectorAll('#c69-pend, #c69-lista')); lega(); });
  return { carta, lega, registra, invia, elenca, identita, rifiuto, pendenti: async () => (await stato(), pendenti) };
}
