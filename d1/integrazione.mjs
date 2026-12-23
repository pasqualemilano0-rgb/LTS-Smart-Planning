/** LTS Smart Planning V6.1.1 — integrazione di D1 con l'interfaccia. DISATTIVATA per impostazione predefinita: senza URL configurato e senza attivazione esplicita non parte alcuna richiesta di rete. */
import { creaD1, httpTrasporto, righeASnap, baseComune } from './client.mjs';
export const D1_URL = '';
const nomeProfilo = p => String(p || 'base').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'base';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** `ctx`: { S, ses (sessione), mem() (memoria), cliente() (client LTS corrente), unisci, dopo() (aggiorna la vista), render, url, f (fetch) }. */
export function creaIntegrazioneD1(ctx) {
  const url = ctx.url ?? D1_URL, f = ctx.f ?? ((...a) => fetch(...a)); let tr = null, D = null, spz = '', attivo = false, msg = '', occupato = false, ancora = false, timer = 0, ultimo = null;
  const bloccato = () => !!ctx.ses.st?.bloccato, guasto = (dove, e) => { ctx.ses.blocca?.(dove + ': ' + (e?.message ?? e)); return e; };
  /** V6.1.6: ogni scrittura locale di D1 si ferma se l'archivio è bloccato e un suo guasto blocca l'archivio; nessuna richiesta di rete parte ad archivio bloccato (anche a sincronizzazione già avviata). */
  const scrivi = async g => { if (bloccato()) throw new Error('archivio bloccato'); try { return await g(); } catch (e) { throw guasto('Archivio locale non scrivibile durante la sincronizzazione', e); } };
  const sicuro = c => c && (c.__d1 ??= { ...c, tx: (...a) => scrivi(() => c.tx(...a)), put: (...a) => scrivi(() => c.put(...a)), del: (...a) => scrivi(() => c.del(...a)) });
  const fx = (...a) => (bloccato() ? Promise.reject(new Error('archivio bloccato: nessun invio')) : f(...a));
  const core = () => sicuro(ctx.ses.core), profilo = () => nomeProfilo(ctx.ses.st?.profilo), loggato = () => !!ctx.cliente?.()?.authenticated;
  let firma = ''; const crea = () => { if (!url || !core()) return null; const fm = profilo() + '|' + spz; if (D && fm !== firma) { tr?.esci().catch(() => {}); tr = D = null; } firma = fm; tr ??= httpTrasporto(url, { credenziale: () => ctx.cliente().provaD1(), profilo: profilo(), ...(spz ? { spazio: spz } : {}) }, fx); return D ??= creaD1(core(), { trasporto: tr }); };
  /** V6.9: spazio operativo condiviso (ruolo assegnato dal server); vuoto = profilo personale come in V6.8. */
  const leggi = async () => { spz = (url && (await core()?.get('d1:spazio'))) || ''; const d = crea(); attivo = !!d && !!(await core().get('d1:attivo')); return attivo; };
  const chiaveMem = () => 'm:' + (ctx.ses.archivio?.mem ?? 'reale') + ':obs';
  const obsLocali = async () => ((await core().get(chiaveMem())) ?? []).filter(o => o && typeof o.id === 'string');
  /** Adattatore verso lo stato dell'app: ogni ricezione salva dati e cursore nella STESSA transazione (Archivio.salva con `extra`). */
  const host = {
    /** Solo lo stato SALVATO nell'archivio locale viene confrontato e inviato: mai modifiche in memoria non ancora salvate. */
    snapshot: () => { const c = ctx.ses.archivio?.cache.cur; if (!c) throw new Error('nessuno stato salvato da inviare'); return c; }, obsLocali,
    async applicaDati(righe, agg, ack = {}) {
      if (righe.length) { const { snap } = righeASnap(righe), ha = k => righe.some(r => r.t === 'config' && r.k === k); if (!ha('flags')) for (const k of ['learn', 'adv', 'etaQ']) delete snap[k]; if (!ha('prog')) delete snap.prog; if (!ha('seq')) delete snap.seq; ctx.unisci(ctx.S, snap, baseComune(ack)); }
      if (bloccato()) throw new Error('archivio bloccato'); const rc = await ctx.ses.archivio.salva(ctx.S, { extra: agg }).catch(e => { throw guasto('Salvataggio dei dati ricevuti non riuscito', e); }); if (!rc.ok) throw new Error('salvataggio dei dati ricevuti non riuscito'); if (righe.length) ctx.dopo?.();
    },
    async applicaMem(righe, agg) { const obs = righeASnap(righe).obs, K = chiaveMem(); await core().tx([K, ...agg.chiavi], cur => { const a = cur[K] ?? [], ids = new Set(a.map(o => o.id)), nuove = obs.filter(o => !ids.has(o.id)); return [...(nuove.length ? [[K, [...a, ...nuove]]] : []), ...agg.fn(cur)]; }); if (obs.length) await ctx.mem?.()?.sync?.(); },
  };
  /** Una volta al giorno: potatura dei registri e backup incrementale (sul server). */
  /** V6.2.1: il giorno è segnato SOLO dopo manutenzione e backup riusciti e verificati sul server (catena integra); un errore (429, 503, rete) lascia il backup da rifare al ciclo successivo. */
  async function giornaliero() {
    const ora = Date.now(), u = (await core().get('d1:giorno')) ?? 0; if (ora - u < 864e5) return null;
    const m = await tr.manutenzione(); if (m.stato !== 200) return { backup: 'rinviato', stato: m.stato, ritenta: m.ritenta };
    const b = await tr.backup(); if (b.stato !== 200 || !b.json?.ok) return { backup: 'rinviato', stato: b.stato, ritenta: b.ritenta };
    const v = await tr.verificaBackup(b.json.id); if (v.stato !== 200 || !v.json?.ok || (b.json.sum && v.json.sum !== b.json.sum && !b.json.nessuna_modifica)) return { backup: 'non-verificato', stato: v.stato };
    await core().put([['d1:giorno', ora]]); return { backup: 'ok', id: b.json.id };
  }
  async function sincronizza() {
    if (ctx.ses.st?.bloccato) return { fermo: 'archivio-bloccato' }; if (occupato) { ancora = true; return { fermo: 'occupato' }; } if (!(await leggi())) return { fermo: 'disattivato' };
    if (!loggato()) { await tr?.esci(); return { fermo: 'non-autenticato' }; }
    occupato = true; try { await ctx.ses.flush(); if (bloccato()) return { fermo: 'archivio-bloccato' }; ultimo = await D.sincronizza(host); if (bloccato()) return (ultimo = { ...ultimo, fermo: 'archivio-bloccato' }); if (!ultimo.fermo) { const g = await giornaliero(); if (g) ultimo = { ...ultimo, giornaliero: g }; if (g?.backup && g.backup !== 'ok') riprova(g.ritenta); } else riprova(ultimo.ritenta, ultimo.fermo); return ultimo; } catch (e) { return { fermo: 'errore', errore: String(e?.message ?? e) }; } finally { occupato = false; if (ancora) { ancora = false; programma(); } }
  }
  const programma = (ms = 1500) => { clearTimeout(timer); timer = setTimeout(() => { sincronizza().then(() => ctx.rinfresca?.()); }, ms); timer?.unref?.(); };
  /** Nuovo tentativo programmato: Retry-After del server (429/503), altrimenti 60 s per rete e servizio non disponibile; mai per D1 disabilitato o autorizzazione. */
  const riprova = (sec, fermo = '') => { if (['disabilitato', 'non-autorizzato', 'non-autenticato', 'disattivato', 'occupato', 'archivio-bloccato', 'spazio'].includes(fermo)) return; if (sec || ['rete', 'non-disponibile', 'errore-server', 'quota', ''].includes(fermo)) programma(Math.min(Math.max(+sec || 60, 5), 3600) * 1000); };
  const dopoCommit = () => { if (ctx.ses.st?.bloccato) return; if (!url || !D) { if (!url) return; crea(); } core()?.get('d1:attivo').then(a => { if (a) programma(); }).catch(() => {}); };
  async function attiva() {
    if (!url) return 'D1 non configurato in questa installazione.'; if (!loggato()) return 'Accedi prima a LTS con password e Authenticator.'; const d = crea(); if (!d) return 'Archivio locale non pronto.';
    await d.abilita(true); await ctx.ses.flush(); const m = await d.migra(host); if (!m.migrato && m.motivo !== 'già migrata') { await d.abilita(false); return 'Attivazione annullata: ' + m.motivo; }
    attivo = true; const r = await sincronizza(); return r.fermo && r.fermo !== 'occupato' ? 'Attivo; sincronizzazione sospesa (' + r.fermo + '): le modifiche restano in coda.' : 'Attivo e sincronizzato.';
  }
  async function disattiva() { const d = crea(); if (d) await d.abilita(false); attivo = false; clearTimeout(timer); await tr?.esci(); return 'Disattivato. I dati locali sono intatti.'; }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && url) leggi().then(a => { if (a) programma(); }).catch(() => {}); });
  const carta = () => `<section class="card" id="d1"><h2>Archivio D1</h2><p class="note">Archivio autorevole su Cloudflare D1 con sessione individuale verificata da LTS (Authenticator). Disattivato per impostazione predefinita: i dati restano sul dispositivo finché non lo attivi.</p><p id="d1-st"><b>Stato:</b> ${esc(!url ? 'non configurato' : attivo ? 'attivo' : 'disattivato')}</p><div class="row"><button class="btn" id="d1-on" type="button" disabled>Attiva</button><button class="btn alt" id="d1-sync" type="button" disabled>Sincronizza ora</button><button class="btn alt" id="d1-off" type="button" disabled>Disattiva</button></div>${ctx.ses.st?.haLocale ? '<div class="row"><p class="note">Esistono dati locali precedenti non assegnati a un account (conservati intatti).</p><button class="btn alt" id="d1-adotta" type="button">Assegna a questo account</button></div>' : ''}<div class="row"><label>Spazio condiviso <input id="d1-spz" maxlength="40" pattern="[a-z0-9_-]*" placeholder="personale" value="${esc(spz)}"${url ? '' : ' disabled'}></label></div><p class="note" id="d1-msg" role="status">${esc(msg)}</p></section>`;
  async function lega() {
    const q = s => document.querySelector(s); if (!q('#d1')) return; await leggi().catch(() => {});
    const q1 = q('#d1-st'), aggiorna = () => { if (!q('#d1')) return; q1.innerHTML = '<b>Stato:</b> ' + esc(!url ? 'non configurato' : attivo ? (loggato() ? 'attivo' : 'attivo, in attesa di accesso LTS') : 'disattivato') + (ultimo?.fermo ? ' · ' + esc(ultimo.fermo) : ''); q('#d1-on').disabled = !url || attivo; q('#d1-sync').disabled = !attivo; q('#d1-off').disabled = !attivo; q('#d1-msg').textContent = msg; };
    const az = fn => async () => { try { msg = await fn(); } catch (e) { msg = 'Errore: ' + String(e?.message ?? e).slice(0, 120); } aggiorna(); };
    q('#d1-spz').onchange = az(async () => { const v = q('#d1-spz').value.trim().toLowerCase(); if (!/^[a-z0-9_-]{0,40}$/.test(v)) return 'Nome spazio non valido.'; await core().put([['d1:spazio', v]]); await tr?.esci(); tr = D = null; await leggi(); return v ? 'Spazio condiviso «' + v + '»: ruolo e permessi assegnati dal server.' : 'Profilo personale.'; });
    q('#d1-on').onclick = az(attiva); const ad = q('#d1-adotta'); if (ad) ad.onclick = az(async () => { const r = await ctx.ses.adotta(); if (r.errore) return r.errore; await ctx.mem?.()?.sync?.(); ctx.dopo?.(); return `Assegnati ${r.assegnati} viaggi e ${r.osservazioni} osservazioni all'account attivo.`; }); q('#d1-off').onclick = az(disattiva); q('#d1-sync').onclick = az(async () => { const r = await sincronizza(); return r.fermo ? 'Sincronizzazione sospesa: ' + r.fermo : 'Sincronizzato.'; }); aggiorna();
  }
  return { carta, lega, dopoCommit, sincronizza, attiva, disattiva, attivo: leggi, configurato: () => !!url };
}
