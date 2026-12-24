/** V6.6.1 CONTINUITÀ DELLA SESSIONE — sessione LTS e bozza conservate solo nella scheda corrente (sessionStorage). Il contenuto è considerato non affidabile: l'accesso torna solo dopo la conferma del server. Mai password, codici, localStorage, IndexedDB, backup o invio tra schede. */
import { shash } from './lts-import.mjs';
import { normKey } from './lts-adapter.mjs';
import { isDirty } from './v47.js';

const K = 'lts-sp-continuita-v1', KB = 'lts-sp-bozze-v1', APP = 'smart-planning', GIORNO = 86400000, MAX_BOZZE = 3;
const TOKEN = /^[^\s]{1,4096}$/, RINNOVO = /^[A-Za-z0-9._-]{8,4096}$/, ID = /^[\w:.-]{1,128}$/;

/** Una sola scheda viva per sessione: il blocco dura quanto la pagina; una scheda duplicata non lo ottiene e scarta la propria copia (il token rotante non si usa mai due volte). */
export function creaCassa({ host, archivio = () => globalThis.sessionStorage, locks = globalThis.navigator?.locks, now = () => Date.now(), pazienza = 3000 }) {
  let sid = null, lascia = null, attiva = !!locks;
  const usa = f => { try { return f(archivio()) ?? null; } catch { attiva = false; return null; } };
  usa(a => a.getItem(K));
  const via = k => usa(a => a.removeItem(k));
  const scrivi = (k, v) => { try { archivio().setItem(k, JSON.stringify(v)); return true; } catch { via(k); attiva = false; return false; } };
  const leggiJson = k => usa(a => { try { return JSON.parse(a.getItem(k) || 'null'); } catch { a.removeItem(k); return null; } });
  const possiedi = id => new Promise(ok => {
    const c = new AbortController(), t = setTimeout(() => c.abort(), pazienza);
    locks.request('lts-sp-continuita:' + id, { signal: c.signal }, () => { clearTimeout(t); return new Promise(r => { ok(r); }); }).catch(() => ok(null));
  });
  const valido = r => r && r.v === 1 && r.app === APP && r.host === host && ID.test(r.sid ?? '') && typeof r.uid === 'string' && ID.test(r.uid) && typeof r.access === 'string' && TOKEN.test(r.access) && typeof r.refresh === 'string' && RINNOVO.test(r.refresh)
    && Number.isFinite(r.exp) && Number.isFinite(r.salvata) && r.salvata <= now() + 300000 && r.exp > r.salvata && r.exp - r.salvata <= GIORNO;
  return {
    get attiva() { return attiva; },
    /** Solo un indizio per la vista: la credenziale resta da verificare. */
    get presente() { return attiva && !!leggiJson(K); },
    salva({ uid, access, refresh, exp }) {
      if (!attiva) return false;
      if (!sid) { const mio = sid = crypto.randomUUID(); possiedi(mio).then(r => { if (sid === mio) lascia = r; else r?.(); }); }
      return scrivi(K, { v: 1, app: APP, host, sid, uid, access, refresh, exp, salvata: now() });
    },
    togli() { via(K); sid = null; lascia?.(); lascia = null; },
    async leggi() {
      const r = leggiJson(K); if (!attiva || !r) return null; if (!valido(r)) { via(K); return null; }
      const l = await possiedi(r.sid); if (sid) { l?.(); return null; }
      if (!l) { via(K); via(KB); return { duplicata: true }; }
      const ora = leggiJson(K); if (!valido(ora) || ora.sid !== r.sid) { l(); return null; }
      sid = r.sid; lascia = l; return ora;
    },
    bozze: () => { const b = leggiJson(KB); return b?.v === 1 && Array.isArray(b.voci) ? b.voci.filter(x => x && typeof x === 'object' && typeof x.uid === 'string' && typeof x.amb === 'string') : []; },
    salvaBozze: voci => (attiva && voci.length ? scrivi(KB, { v: 1, voci }) : via(KB)),
  };
}

const CAMPI = ['operazione', 'mode', 'tipo', 'cliente', 'destinazione', 'dataIt', 'ora', 'compagnia', 'formato', 'ritiro', 'riconsegna', 'container', 'booking', 'sigillo', 'note', 'valore', 'priorita', 'fin_da', 'fin_a', 'cs', 'aggsito', 'portoSel', 'prov', 'step', 'da'];
const SEDI = ['ritiro', 'destinazione', 'riconsegna', 'aggsito'], impronta = c => shash(normKey(c));
/** Bozza minima: il nome di un cliente importato da LTS diventa un'impronta, ricostruita dal catalogo dopo la verifica. */
export function riduci(f, locations) {
  const o = Object.fromEntries(CAMPI.filter(k => f[k] != null && f[k] !== '').map(k => [k, f[k]]));
  if (o.cliente && locations.some(l => l.fonte === 'lts' && l.cliente && normKey(l.cliente) === normKey(o.cliente))) { o._ch = impronta(o.cliente); delete o.cliente; }
  return o;
}
export function ricomponi(o, locations) {
  const f = Object.fromEntries(CAMPI.filter(k => o?.[k] != null && (typeof o[k] === 'string' || k === 'prov')).map(k => [k, o[k]])), persi = [];
  if (f.prov) f.prov = Object.fromEntries(Object.entries(Object(f.prov)).filter(([k, v]) => /^\w{1,20}$/.test(k) && /^[a-z ]{1,20}$/.test(v)));
  if (o?._ch) { const l = locations.find(x => x.cliente && impronta(x.cliente) === o._ch); if (l) f.cliente = l.cliente; else persi.push('cliente'); }
  for (const k of SEDI) if (f[k] && !locations.some(l => l.id === f[k])) { delete f[k]; persi.push(k === 'destinazione' ? 'stabilimento' : k); }
  return { f, persi };
}

/** X: stato e funzioni di app.js (S, SES, vw, client, form, tab, ltsState, flash, render, modifica(), attiva()). */
export function creaContinuita(X, cassa, doc = document, win = window) {
  const { S, SES } = X, q = s => doc.querySelector(s), ambito = uid => uid + '|' + SES.st.profilo;
  // LTS e Direct Sync condividono il meccanismo della bozza, non le identità.
  // Direct Sync espone soltanto l'account AAL2 della scheda e dell'archivio attivo.
  const identita = () => {
    const c = X.client;
    if (c) return c.userId && (c.authenticated || c.inRipresa) ? { uid: c.userId, fonte: 'lts', pronta: c.authenticated } : null;
    const d = X.diretto?.();
    return d?.uid && d.uid === SES.st.account ? { uid: d.uid, fonte: 'direct71', pronta: d.pronta } : null;
  };
  let timer = null, incorso = false, coda = cassa.bozze(), scritta = '';
  const attivati = new WeakSet(), mie = new WeakSet();
  const stato = t => { if (X.ltsState === t) return; X.ltsState = t; if (!X.modifica()) return X.render(); const m = q('#mode'); if (m) m.textContent = 'LTS ' + t; const f = q('#foot'); if (f) f.textContent = 'LTS ' + t; };
  const lenta = () => (win.navigator.onLine === false ? 'offline: ripresa automatica' : 'non raggiungibile: ripresa automatica');

  function programma() { clearTimeout(timer); const c = X.client, ms = c?.attesa; if (ms == null || doc.hidden || win.navigator.onLine === false) return; timer = setTimeout(giro, c.authenticated && !attivati.has(c) ? 30000 : Math.min(2147483647, Math.max(1000, ms))); }
  /** Un solo giro alla volta: rinnovo o verifica senza ricostruire la vista. Gli esiti definitivi passano da onExpire del client. */
  async function giro() {
    clearTimeout(timer); const c = X.client; if (!c || c.attesa == null || SES.st.bloccato) return;
    if (win.navigator.onLine === false) { if (c.inRipresa) stato(lenta()); return; }
    if (incorso || doc.hidden) return; if (c.attesa > 0 && !c.authenticated) return programma(); incorso = true;
    try {
      if (c.inRipresa) stato('verifica della sessione'); await c.mantieni();
      if (X.client === c && c.authenticated && !attivati.has(c)) await X.attiva();
    } catch { if (X.client === c && (c.inRipresa || !attivati.has(c))) stato(lenta()); } finally { incorso = false; programma(); }
  }
  /** Bozza corrente: modulo Nuovo viaggio oppure soli campi cambiati di una modifica. */
  function corrente(uid = identita()?.uid, fonte = identita()?.fonte ?? 'lts') {
    if (!uid) return null;
    const t = q('#tf'), e = q('[data-qe]'), base = { uid, amb: ambito(uid), ...(fonte === 'direct71' ? { fonte } : {}), fuoco: doc.activeElement?.closest?.('#tf,[data-qe]') ? doc.activeElement.name || '' : '' };
    if (e) { const v = S.trips.find(x => x.id === e.dataset.qe), d = {}; for (const i of e.elements) if (i.name && (i.tagName === 'SELECT' ? i.value !== ([...i.options].find(o => o.defaultSelected) ?? i.options[0])?.value : i.value !== i.defaultValue)) d[i.name] = i.value; if (v?.uid && Object.keys(d).length) return { ...base, uv: v.uid, campi: Object.fromEntries(Object.entries(d).map(([k, x]) => (k === 'cliente' ? [riduci({ cliente: x }, S.locations)].map(r => (r._ch ? ['_ch', r._ch] : ['cliente', x]))[0] : [k, x]))) }; }
    const f = { ...X.form, ...(t ? Object.fromEntries(new FormData(t)) : {}) }; return isDirty(f) ? { ...base, form: riduci(f, S.locations), aperto: !!t } : null;
  }
  const scrivi = cur => { const v = [...coda, ...(cur ? [cur] : [])].slice(-MAX_BOZZE), j = JSON.stringify(v); if (j !== scritta) { scritta = j; cassa.salvaBozze(v); } };
  const salva = () => { if (identita()) scrivi(corrente()); };
  const mia = v => { const i = identita(); return i?.uid === v.uid && i.fonte === (v.fonte ?? 'lts') && v.amb === ambito(v.uid); };
  function applica(v) {
    coda = coda.filter(x => x !== v); let persi = [];
    if (v.uv) {
      const t = S.trips.find(x => x.uid === v.uv); if (!t) { X.flash = 'La modifica in corso riguardava un viaggio non più presente.'; return true; }
      const { _ch, ...d } = Object(v.campi); if (_ch) { const l = S.locations.find(x => x.cliente && impronta(x.cliente) === _ch); if (l) d.cliente = l.cliente; else persi.push('cliente'); }
      Object.assign(X.vw, { edit: t.id, mode: 'tutti', f: '', q: t.id }); X.vw.open.add(t.id); X.tab = 'viaggi';
      queueMicrotask(() => { const f = q('[data-qe]'); if (f) for (const [k, x] of Object.entries(d)) { const i = f.elements[k]; if (i && typeof x === 'string') i.value = x; } metti(v.fuoco); salva(); });
    } else {
      const r = ricomponi(v.form, S.locations); persi = r.persi; X.form = mie.has(v) ? { ...r.f, ...Object.fromEntries(CAMPI.filter(k => k !== 'prov' && X.form[k]).map(k => [k, X.form[k]])), prov: { ...r.f.prov, ...X.form.prov } } : { ...X.form, ...r.f };
      if (v.aperto) { X.tab = 'nuovo'; queueMicrotask(() => metti(v.fuoco)); }
    }
    X.flash = 'Bozza ripresa.' + (persi.length ? ' Da riselezionare: ' + persi.join(', ') + '.' : ''); return true;
  }
  const metti = n => { const e = /^\w{1,20}$/.test(n || '') && q(`#tf [name=${n}],[data-qe] [name=${n}]`); if (!e) return; const d = e.closest('details'); if (d) d.open = true; e.focus({ preventScroll: true }); };
  const occupato = () => { const t = q('#tf'); return !!(X.vw.edit || X.vw.panel || isDirty({ ...X.form, ...(t ? Object.fromEntries(new FormData(t)) : {}) })); };

  for (const e of ['input', 'change']) doc.addEventListener(e, salva);
  win.addEventListener('pagehide', salva); win.addEventListener('pageshow', () => { giro(); });
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) salva(); else giro(); });
  win.addEventListener('online', () => { X.client?.sveglia?.(); giro(); }); win.addEventListener('offline', () => { clearTimeout(timer); giro(); });
  doc.addEventListener('click', e => {
    const b = e.target.closest?.('[data-bz]'); if (!b) return; const v = coda.find(mia); if (!v) return;
    if (b.dataset.bz === 'via') { coda = coda.filter(x => x !== v); scrivi(corrente()); return X.render(); }
    const c = corrente(); if (c && !mie.has(v)) { coda.push(c); X.form = {}; X.vw.edit = null; } applica(v); X.render();
  });

  return {
    cassa, giro, salva, programma,
    /** All'apertura: solo una credenziale dello stesso account a cui appartiene l'archivio attivo; mai un cambio di archivio automatico. */
    async avvio() {
      // Cambio account/profilo: non lasciare bozze Direct di un archivio diverso nella scheda.
      const prima = coda.length; coda = coda.filter(v => v.fonte !== 'direct71' || (v.uid === SES.st.account && v.amb === ambito(v.uid)));
      if (coda.length !== prima) scrivi(null);
      const r = await cassa.leggi(); if (!r || X.client) return;
      if (r.duplicata) { coda = []; X.messaggio = 'Sessione già attiva in un’altra scheda: per usare anche questa accedi di nuovo.'; return stato('non connesso'); }
      const c = X.nuovo(); c.riprendi(r);
      if (r.uid !== SES.st.account) { coda = []; cassa.salvaBozze([]); X.client = null; c.logout(); X.messaggio = 'In questo dispositivo è attivo l’archivio di un altro account: accedi di nuovo.'; return stato('non connesso'); }
      X.client = c; coda = coda.filter(v => v.uid === r.uid); stato(win.navigator.onLine === false ? lenta() : 'verifica della sessione'); await giro();
    },
    /** Account confermato e archivio corretto: le bozze di altri account sono eliminate. */
    entra(c) { attivati.add(c); coda = coda.filter(v => v.uid === c.userId); salva(); programma(); },
    /** Prima di una ricarica per cambio archivio: la bozza segue l'account solo se l'archivio di partenza non era di un altro account. */
    trasferisci(da) { if (da && da !== X.client?.userId) { coda = []; cassa.salvaBozze([]); X.vw.edit = null; X.form = {}; } else salva(); },
    /** Sessione scaduta o revocata: la bozza completa resta ridotta e legata all'account, fuori dalla vista. */
    scaduta(uid) { const v = corrente(uid, 'lts'); if (v) { mie.add(v); coda = [...coda, v].slice(-MAX_BOZZE); } scritta = ''; scrivi(null); clearTimeout(timer); },
    /** Revoca/scadenza Direct: mantieni la bozza ridotta dell'archivio corrente, non mostrare i dati riservati senza accesso. */
    scadutaDiretta(uid) {
      if (!uid || uid !== SES.st.account) return;
      const v = corrente(uid, 'direct71'); if (v) { mie.add(v); coda = [...coda, v].slice(-MAX_BOZZE); }
      scritta = ''; scrivi(null);
    },
    /** Uscita esplicita: cancella la continuità persistita Direct, senza toccare viaggi o bozze manuali in memoria. */
    scartaDiretta(uid) { coda = coda.filter(v => v.fonte !== 'direct71' || (uid && v.uid !== uid)); scritta = ''; scrivi(null); },
    chiusa() { if (coda.some(v => mie.has(v))) { coda = coda.filter(v => !mie.has(v)); scrivi(identita() ? corrente() : null); } },
    scarta() { coda = []; scritta = ''; cassa.salvaBozze([]); clearTimeout(timer); },
    get inAttesa() { return !!identita()?.pronta && coda.some(mia); },
    /** Il primo aggiornamento può completarsi con il modulo ancora vuoto: non c'è nulla da perdere. */
    libero: () => coda.some(mia) && !occupato(),
    riprendi() { const v = S.live && identita()?.pronta && coda.find(mia); return v && (mie.has(v) ? !(X.vw.edit || X.vw.panel) : !occupato()) ? applica(v) : false; },
    avviso() { return this.inAttesa ? `<section class="card draft" role="status"><b>Bozza in attesa dei dati ${identita()?.fonte === 'direct71' ? 'Direct Sync' : 'LTS'}</b><span class="note">Riprende da sola dopo l’aggiornamento.</span><span class="row"><button type="button" class="btn sm" data-bz="ora">Riprendi ora</button><button type="button" class="btn alt sm" data-bz="via">Scarta</button></span></section>` : ''; },
    nota: () => (cassa.attiva ? 'Ricaricando questa scheda il collegamento riprende dopo la verifica di LTS; chiudendola serve un nuovo accesso.' : 'Questo browser non consente di mantenere la sessione: ricaricando la pagina serve un nuovo accesso.'),
  };
}
