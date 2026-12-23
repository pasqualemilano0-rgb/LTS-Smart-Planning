/** LTS Smart Planning V6.9 — operatività condivisa: gestione dello spazio (responsabile) e postazione piazzale senza account LTS.
 *  DISATTIVATA finché D1_URL è vuoto: nessuna richiesta di rete. Permessi applicati dal server (ruoli, allowlist, impegni); questa interfaccia non è un controllo di sicurezza. */
import { httpTrasporto } from './d1/client.mjs';
import { D1_URL } from './d1/integrazione.mjs';

export const EVENTI69 = [['arrivo', 'Arrivo'], ['sgancio', 'Sgancio'], ['aggancio', 'Aggancio (conferma fisica)'], ['disponibile', 'Disponibile'], ['attesa', 'In attesa'], ['consegna', 'Consegna'], ['pronto_rimorchio', 'Pronto su rimorchio (conferma fisica)']];
const CONTAINER = /^[A-Z]{4}\d{7}$/, FISICA = new Set(['aggancio', 'pronto_rimorchio']), K_SEG = 'x:postazione69', K_CODA = 'x:postazione69:coda', SPAZIO = 'lts';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const RUOLI = [['admin', 'Responsabile'], ['programmatore', 'Programmatore'], ['piazzale', 'Piazzale']];

/** Evento di piazzale valido per il server (stesse regole), altrimenti messaggio d'errore. */
export function evento69({ tipo, container, sede = '', conferma = false }, ts = new Date().toISOString()) {
  const c = String(container ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!EVENTI69.some(([k]) => k === tipo)) return { errore: 'Scegli l’evento.' };
  if (!CONTAINER.test(c)) return { errore: 'Numero container non valido (4 lettere e 7 cifre).' };
  if (FISICA.has(tipo) && !conferma) return { errore: 'Serve la conferma fisica sul posto.' };
  const s = String(sede ?? '').trim().slice(0, 80);
  return { body: { tipo, container: c, ts, origine: 'reale', ...(conferma ? { conferma: true } : {}), ...(s ? { sede: s } : {}) } };
}

export function creaCondiviso({ core, cliente, url = D1_URL, f = (...a) => fetch(...a), uuid = () => crypto.randomUUID() }) {
  let gest = null, post = null, membri = null, nuovo = null, eventi = [], msg = '', occupato = false, pronto = false;
  const trG = () => (gest ??= httpTrasporto(url, { credenziale: () => cliente().provaD1(), spazio: SPAZIO }, f));
  const trP = () => (post ??= httpTrasporto(url, { postazione: async () => (await core().get(K_SEG)) ?? null }, f));
  const errore = r => (r.stato === 0 ? 'rete assente' : r.json?.errore ?? 'errore ' + r.stato);
  /** Coda locale persistente e idempotente (stesso opid ⇒ nessun doppione): si svuota al ritorno della rete. */
  async function invia() {
    let inviati = 0;
    for (const op of (await core().get(K_CODA)) ?? []) {
      const r = await trP().push(op);
      if (r.stato !== 200 && r.stato !== 400) { msg = 'In coda: ' + errore(r) + '. Nessun evento perso.'; break; }
      if (r.stato === 400) msg = 'Evento scartato dal server: ' + errore(r); else inviati++;
      await core().tx([K_CODA], c => [[K_CODA, (c[K_CODA] ?? []).filter(x => x.opid !== op.opid)]]);
    }
    return inviati;
  }
  async function registra(dati) {
    const e = evento69(dati); if (e.errore) return e.errore;
    await core().tx([K_CODA], c => [[K_CODA, [...(c[K_CODA] ?? []), { client: 'postazione', opid: 'pz-' + uuid(), changes: [{ t: 'osservazioni', k: 'ev-' + uuid(), op: 'put', base: 0, body: e.body }] }]]]);
    msg = ''; const n = await invia(); await elenca(); return n ? 'Evento registrato.' : msg || 'Evento in coda.';
  }
  async function elenca() { const r = await trP().pull(0, 200, 'm'); if (r.stato === 200) eventi = r.json.righe.map(x => x.body).filter(b => b?.tipo).slice(-20).reverse(); return r; }
  const sezioneGestione = () => !membri ? '' : `<table class="tbl"><thead><tr><th>Membro</th><th>Ruolo</th><th></th></tr></thead><tbody>${membri.map(m => `<tr><td>${esc(m.nome || m.id.slice(0, 8))}${m.postazione ? ' · postazione' : ''}</td><td>${m.attivo ? `<select data-ruolo="${esc(m.id)}">${RUOLI.filter(([k]) => !m.postazione || k === 'piazzale').map(([k, l]) => `<option value="${k}"${k === m.ruolo ? ' selected' : ''}>${l}</option>`).join('')}</select>` : 'revocato'}</td><td>${m.attivo ? `<button class="btn alt" type="button" data-revoca="${esc(m.id)}">Revoca</button>` : ''}</td></tr>`).join('')}</tbody></table>
    <div class="row"><input id="c69-pnome" maxlength="60" placeholder="Nome postazione (es. Piazzale Nord)"><button class="btn" type="button" id="c69-pnuova">Nuova postazione piazzale</button></div>
    ${nuovo ? `<p class="note" role="status">Codice della postazione «${esc(nuovo.nome)}» (mostrato una sola volta, da inserire sul dispositivo del piazzale): <code id="c69-codice">${esc(nuovo.segreto)}</code></p>` : ''}`;
  const carta = () => `<section class="card" id="c69"><h2>Operatività condivisa</h2>
    <p class="note">Spazio operativo condiviso tra PC, smartphone e piazzale con ruoli verificati dal server. ${url ? '' : '<b>Non attivo</b>: D1 non è configurato in questa installazione (nessuna richiesta di rete).'}</p>
    <h3>Responsabile</h3><div class="row"><button class="btn alt" type="button" id="c69-gest"${url ? '' : ' disabled'}>Gestisci membri e postazioni</button></div><div id="c69-g">${sezioneGestione()}</div>
    <h3>Postazione piazzale</h3><p class="note">Senza account LTS: il responsabile crea la postazione e consegna il codice. Registra solo eventi confermati con numero container; nessun compenso visibile.</p>
    <div class="row"><input id="c69-seg" maxlength="64" placeholder="Codice postazione" autocomplete="off"${url ? '' : ' disabled'}><button class="btn alt" type="button" id="c69-salva"${url ? '' : ' disabled'}>Abilita questo dispositivo</button><button class="btn alt" type="button" id="c69-oblio"${url ? '' : ' disabled'}>Dimentica</button></div>
    <form id="c69-ev" class="row"><select name="tipo" aria-label="Evento">${EVENTI69.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><input name="container" placeholder="Container (es. MSCU1234567)" maxlength="13" autocapitalize="characters" required><input name="sede" placeholder="Sede (facoltativa)" maxlength="80"><label><input type="checkbox" name="conferma"> Confermo sul posto</label><button class="btn" type="submit"${url ? '' : ' disabled'}>Registra evento</button></form>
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
    q('#c69-salva').onclick = az(async () => { const v = q('#c69-seg').value.trim().toLowerCase(); if (!/^[a-f0-9]{64}$/.test(v)) return 'Codice postazione non valido.'; await core().put([[K_SEG, v]]); await post?.esci(); post = null; const r = await elenca(); return r.stato === 200 ? 'Dispositivo abilitato come postazione piazzale.' : 'Codice non accettato: ' + errore(r); });
    q('#c69-oblio').onclick = az(async () => { await post?.esci(); post = null; await core().del(K_SEG); eventi = []; return 'Postazione dimenticata su questo dispositivo.'; });
    /** All'apertura (anche dopo una ricarica): coda in sospeso inviata ed eventi recenti mostrati, una sola volta. */
    if (!pronto) { pronto = true; core().get(K_SEG).then(sg => sg && az(async () => { await invia(); await elenca(); })()).catch(() => {}); }
    q('#c69-ev').onsubmit = az(async () => { const d = Object.fromEntries(new FormData(q('#c69-ev'))); return registra({ ...d, conferma: d.conferma === 'on' }); });
  }
  if (typeof addEventListener === 'function' && url) addEventListener('online', () => { core().get(K_SEG).then(s => s && invia()).catch(() => {}); });
  return { carta, lega, registra, invia, elenca };
}
