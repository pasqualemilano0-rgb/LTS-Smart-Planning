/** V7.0 LTS Intelligence — memoria verificabile, apprendimento incrementale e previsioni probabilistiche. Libreria pura: nessuna rete, nessun orologio implicito, nessun servizio esterno; NON collegata all'app.
 *  Lo stato appreso è sempre funzione del solo registro corrente: correzioni, cancellazioni e revoche tolgono il contributo precedente. Tempi in minuti assoluti locali, come engine.js. */
import { dayIndex, parseTime, rng, hashInputs } from './engine.js';
import { fascia } from './memory.js';

export const SCHEMA70 = 'lts-sp-intelligenza/1', MODELLO = '7.0.0', MOTIVI = ['preferenza', 'vincolo_mancante', 'errore_dati', 'imprevisto', 'altro'];
export const PARAM70 = { emivita: 120, K: 20, campioni: 150 };
const Q3 = [0.5, 0.8, 0.9], G = 1440, MAX_LOTTO = 5000, testo = (v, n = 120) => (typeof v === 'string' && v.trim() && v.length <= n ? v : null), intero = v => Number.isSafeInteger(v) && v >= 0;
const by = (a, b) => a.t - b.t || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0), posto = (L, e) => { let i = 0, j = L.length; while (i < j) { const m = (i + j) >> 1; by(L[m], e) < 0 ? i = m + 1 : j = m; } return i; };
const quantile = (S, q) => { let c = 0; for (const [v, w] of S) { c += w; if (c >= q - 1e-9) return v; } return S.at(-1)[0]; };

/** Per tipo: campi ammessi (nessun nome, telefono, nota o autista), chiavi dal generale allo specifico, livello proprio e fattori della regressione. */
const T = {
  permanenza: { campi: ['sede', 'op'], proprio: 2, livelli: c => [c.op, c.op + '|' + c.f, c.sede + '|' + c.op, c.sede + '|' + c.op + '|' + c.f, c.sede + '|' + c.op + '|' + c.f + '|' + c.g], nomi: ['operazione', 'operazione+fascia', 'sede+operazione', 'sede+operazione+fascia', 'sede+operazione+fascia+giorno'], fattori: c => [c.sede + '|' + c.op, 'o' + c.o2, 'g' + c.g, c.sede + '|' + c.f] },
  percorrenza: { campi: ['a', 'b', 'previsti'], proprio: 3, livelli: c => ['', c.f, [c.a, c.b].sort().join('~'), c.a + '>' + c.b, c.a + '>' + c.b + '|' + c.f], nomi: ['tutte le tratte', 'fascia', 'tratta nei due versi', 'tratta', 'tratta+fascia'], fattori: c => [c.a + '>' + c.b, 'o' + c.o2, 'g' + c.g, c.a + '>' + c.b + '|' + c.f] },
  terminale: { campi: ['sede', 'op'], proprio: 2, livelli: c => [c.op, c.op + '|' + c.f, c.sede + '|' + c.op, c.sede + '|' + c.op + '|' + c.f], nomi: ['flusso', 'flusso+fascia', 'terminal+flusso', 'terminal+flusso+fascia'], fattori: c => [c.sede + '|' + c.op, 'o' + c.o2, 'g' + c.g, c.sede + '|' + c.f] },
};
export const TIPI70 = Object.keys(T);
const RIDGE = [3, 10, 25, 12];
/** Contesto noto prima dell'esito. `at` = minuto assoluto di inizio. */
function contesto(tipo, x, at) {
  const c = {}; for (const k of T[tipo].campi) { c[k] = k === 'previsti' ? +x[k] : testo(x[k]); if (k === 'previsti' ? !(c[k] > 0 && c[k] <= G) : !c[k]) return null; }
  if (c.op && !['carico', 'scarico', 'import', 'export'].includes(c.op) || c.a && c.a === c.b) return null;
  const m = ((at % G) + G) % G; return { ...c, f: fascia(m), o2: Math.floor(m / 120), g: (Math.floor(at / G) + 4) % 7 };
}
/** Evento → voce del registro. Lancia con un motivo: mai un valore corretto o dedotto in silenzio. */
function voce(e, fonte, origine, adesso) {
  const no = m => { throw Object.assign(new Error(m), { scarto: true }); };
  if (!T[e?.tipo]) no('tipo non ammesso'); if (e.origine !== origine) no('origine non ammessa'); if (e.verificato !== true) no('esito non verificato');
  const d = dayIndex(e.data), h = parseTime(e.ora), min = e.min; if (d == null || h == null) no('data o ora non misurate'); if (typeof min !== 'number' || !(min >= 0 && min <= G) || e.tipo === 'percorrenza' && !min) no('durata non valida');
  const at = d * G + h, c = contesto(e.tipo, e, at); if (!c) no('contesto incompleto'); if (at + min > adesso + 5) no('esito futuro');
  return { k: fonte + '|' + e.id, rev: e.rev, tipo: e.tipo, at, t: at + min, min, c, ...(testo(e.rif) ? { rif: e.rif } : {}) };
}
const gela = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') gela(v); return Object.freeze(o); };
const uguali = (a, b) => JSON.stringify({ ...a, rev: 0 }) === JSON.stringify({ ...b, rev: 0 });
const valore = v => (v.tipo === 'percorrenza' ? v.min / v.c.previsti : v.min), scala = (tipo, c) => (tipo === 'percorrenza' ? c.previsti : 1);

/** Candidato C: regressione additiva robusta (pesi di Huber) e regolarizzata su log-durata; residui misurati su dati successivi a quelli di stima. Deterministica: stesso registro, stesso modello. */
function regressione(tipo, V, emivita) {
  if (V.length < 200) return null;
  const F = T[tipo].fattori, N = V.length, C = RIDGE.map(() => new Map()), X = RIDGE.map(() => new Int32Array(N)), y = new Float64Array(N), w = new Float64Array(N), fine = V.at(-1).t, med = a => { const s = Float64Array.from(a).sort(); return s[s.length >> 1]; };
  V.forEach((v, i) => { F(v.c).forEach((g, k) => { let j = C[k].get(g); if (j == null) C[k].set(g, j = C[k].size); X[k][i] = j; }); y[i] = Math.log(Math.max(tipo === 'percorrenza' ? 0.05 : 1, valore(v))); w[i] = 0.5 ** ((fine - v.t) / G / emivita); });
  const stima = n => {
    const mu = med(y.subarray(0, n)), B = C.map(m => new Float64Array(m.size)), r = y.slice(0, n).map(v => v - mu), h = new Float64Array(n);
    for (let it = 0; it < 10; it++) { const c = 1.5 * Math.max(0.02, 1.4826 * med(r.map(Math.abs)));
      for (let k = 0; k < B.length; k++) { const b = B[k], x = X[k], A = new Float64Array(b.length), D = new Float64Array(b.length).fill(RIDGE[k]); for (let i = 0; i < n; i++) { h[i] = w[i] * Math.min(1, c / Math.max(1e-9, Math.abs(r[i]))); A[x[i]] += h[i] * (r[i] + b[x[i]]); D[x[i]] += h[i]; } for (let j = 0; j < A.length; j++) A[j] /= D[j]; for (let i = 0; i < n; i++) r[i] += b[x[i]] - A[x[i]]; B[k] = A; } }
    return { mu, B, r };
  };
  const n0 = Math.floor(N * 0.85), P = stima(n0), Z = stima(N), media = P.r.reduce((a, x) => a + Math.abs(x), 0) / n0 || 1e-9, so = new Float64Array(C[0].size), nn = new Float64Array(C[0].size); for (let i = 0; i < N; i++) { so[X[0][i]] += Math.abs(Z.r[i]); nn[X[0][i]]++; }
  const S = so.map((a, j) => (a + 20 * media) / (nn[j] + 20) / media), res = []; for (let i = n0; i < N; i++) res.push((y[i] - P.mu - P.B.reduce((a, b, k) => a + b[X[k][i]], 0)) / S[X[0][i]]); res.sort((a, b) => a - b);
  const m = Math.min(200, res.length), nomi = C.map(c => [...c.keys()]); return { mu: Z.mu, B: Z.B.map((b, k) => nomi[k].map((g, j) => [g, b[j]])), S: nomi[0].map((g, j) => [g, S[j]]), res: Array.from({ length: m }, (_, i) => res[Math.floor((i + 0.5) * res.length / m)]), n: N, fino: fine };
}
const prepara = f => f && { ...f, _B: f.B.map(x => new Map(x)), _S: new Map(f.S) };

/** @param laboratorio true: accetta solo dati simulati; false: solo dati reali. I due archivi non si possono mescolare né importare l'uno nell'altro. */
export function creaIntelligenza({ laboratorio = false, adesso, param = {} } = {}) {
  if (typeof adesso !== 'function') throw new Error('Orologio esplicito obbligatorio.');
  const origine = laboratorio ? 'simulazione' : 'reale', vuoto = () => ({ reg: new Map(), lapidi: new Map(), assenti: new Map(), fonti: new Map(), prev: new Map(), fb: new Map(), versioni: [{ v: 1, modello: MODELLO, param: { ...PARAM70, ...param }, scelte: Object.fromEntries(TIPI70.map(t => [t, 'B'])), motivo: 'iniziale' }], attiva: 1, seq: 0, ultimoCiclo: null, fit: {} });
  let s = vuoto(), I, cache, rifMap;
  const attiva = () => s.versioni.find(x => x.v === s.attiva), ordinati = tipo => I.tutti.get(tipo) ?? [];
  const metti = v => { const L = I.tutti.get(v.tipo) ?? I.tutti.set(v.tipo, []).get(v.tipo); L.splice(posto(L, v), 0, v); T[v.tipo].livelli(v.c).forEach((g, i) => { const k = v.tipo + i + ':' + g, M = I.g.get(k) ?? I.g.set(k, []).get(k); M.splice(posto(M, v), 0, v); }); if (v.rif) rifMap.set(v.rif, v); };
  const leva = v => { const via = (M, k) => { const L = M.get(k); L.splice(posto(L, v), 1); if (!L.length) M.delete(k); }; via(I.tutti, v.tipo); T[v.tipo].livelli(v.c).forEach((g, i) => via(I.g, v.tipo + i + ':' + g)); if (v.rif && rifMap.get(v.rif) === v) rifMap.delete(v.rif); };
  const indicizza = () => { I = { tutti: new Map(), g: new Map() }; cache = new Map(); rifMap = new Map(); for (const v of [...s.reg.values()].sort(by)) metti(v); };
  indicizza();
  const cambia = (k, v) => { const o = s.reg.get(k); if (o) { leva(o); s.reg.delete(k); delete s.fit[o.tipo]; } if (v) { s.reg.set(k, v); metti(v); } };

  /** Baseline B: miscela gerarchica. Ogni livello pesa n/(n+K) sul campione efficace; il resto passa al livello più generale. */
  function miscela(tipo, c, at) {
    const P = attiva().param, liv = T[tipo].livelli(c), ora = at < (ordinati(tipo).at(-1)?.t ?? -Infinity), key = tipo + liv.join('¦') + (ora ? '@' + at : ''); if (cache.has(key)) return cache.get(key);
    const S = []; let resto = 1, spec = -1, n = 0, gg = 0, ultimo = null;
    for (let i = liv.length - 1; i >= 0 && resto > 1e-6; i--) {
      let L = I.g.get(tipo + i + ':' + liv[i]); if (!L) continue; const fine = ora ? posto(L, { t: at, k: '\uffff' }) : L.length; if (!fine) continue;
      if (i === T[tipo].proprio) { n = fine; ultimo = L[fine - 1].t; gg = new Set(L.slice(0, fine).map(v => Math.floor(v.at / G))).size; } if (spec < 0) spec = i;
      L = L.slice(Math.max(0, fine - P.campioni), fine); const w = L.map(v => 0.5 ** ((L.at(-1).t - v.t) / G / P.emivita)), a = w.reduce((x, y) => x + y, 0), b = w.reduce((x, y) => x + y * y, 0), ne = a * a / b, m = i ? resto * ne / (ne + P.K) : resto;
      L.forEach((v, j) => S.push([valore(v), m * w[j] / a])); resto -= m;
    }
    const tot = S.reduce((x, y) => x + y[1], 0); if (tot > 0) { for (const x of S) x[1] /= tot; S.sort((x, y) => x[0] - y[0]); }
    const r = S.length ? { S, q: Q3.map(q => quantile(S, q)), n, gg, ultimo, spec } : null; cache.set(key, r); return r;
  }
  function conC(tipo, c, at) { const f = s.fit[tipo]; if (!f || f.fino > at) return null; const X = T[tipo].fattori(c), m = f.mu + X.reduce((a, g, k) => a + (f._B[k].get(g) ?? 0), 0), z = f._S.get(X[0]) ?? 1; return { m, z, q: Q3.map(q => Math.exp(m + z * f.res[Math.min(f.res.length - 1, Math.floor(q * f.res.length))])) }; }
  /** Affidabilità: volumi, giorni distinti, recenza e copertura misurata su esiti reali. «Alta» mai dal solo numero di casi. */
  function qualita(tipo, m, at) {
    if (!m || m.n < 5) return 'insufficiente'; if (m.n < 20) return 'bassa'; if (at - m.ultimo > 90 * G) return 'bassa'; if (m.n < 50) return 'media';
    const k = 'cal' + tipo; if (!cache.has(k)) { const c = misure(coppie(tipo)); cache.set(k, c.n >= 50 && c.copertura80 >= 0.72 && c.copertura80 <= 0.9); } return m.gg >= 10 && at - m.ultimo <= 30 * G && cache.get(k) ? 'alta' : 'media';
  }
  function prevedi(tipo, x, at, { soglia = null } = {}) {
    const c = T[tipo] && Number.isFinite(at) ? contesto(tipo, x, at) : null; if (!c) throw new Error('Richiesta di previsione non valida.');
    const noto = Math.min(at, adesso()), b = miscela(tipo, c, noto), k = scala(tipo, c), cc = b && conC(tipo, c, noto), uso = cc && attiva().scelte[tipo] === 'C' ? 'C' : 'B', arr = q => q && q.map(v => Math.round(v * k * 10) / 10), q = arr(uso === 'C' ? cc.q : b?.q);
    let rischio = null; if (b && soglia != null) { const z = soglia / k, p = uso === 'C' ? s.fit[tipo].res.filter(r => cc.m + cc.z * r > Math.log(Math.max(1e-9, z))).length / s.fit[tipo].res.length : b.S.reduce((a, [v, w]) => a + (v > z ? w : 0), 0), N = Math.min(200, b.n) + 2; rischio = +((p * N + 0.5) / (N + 1)).toFixed(3); }
    return { tipo, at, contesto: c, versione: s.attiva, modello: uso, p50: q?.[0] ?? null, p80: q?.[1] ?? null, p90: q?.[2] ?? null, rischio, b: arr(b?.q) ?? null, c: arr(cc?.q) ?? null, n: b?.n ?? 0, giorni: b?.gg ?? 0, ultimo: b?.ultimo ?? null, qualita: qualita(tipo, b, noto), fonte: !b ? 'predefinito' : b.n >= 5 ? 'osservazioni' : 'gruppo', livello: b ? T[tipo].nomi[b.spec] : 'nessuno' };
  }
  /** Coppie previsione→esito: valide solo se la previsione precede l'inizio misurato. Calcolate sul registro corrente, quindi seguono correzioni e cancellazioni. */
  function coppie(tipo, { da = -Infinity, a = Infinity } = {}) { const out = []; for (const p of s.prev.values()) { if (p.tipo !== tipo || p.at < da || p.at >= a) continue; const v = rifMap.get(p.id); if (v?.tipo === tipo && p.fatta <= v.at && T[tipo].campi.every(k => p.contesto[k] === v.c[k])) out.push({ p, y: v.min, g: Math.floor(v.at / G) }); } return out; }

  /** Ciò che non deve mai tornare da una copia precedente. */
  const vie = () => ({ lapidi: [...s.lapidi], assenti: [...s.assenti], revocate: [...s.fonti].filter(([, f]) => f.revocata).map(([k]) => k) });
  function togli(n, { lapidi, assenti, revocate }) {
    for (const [L, M] of [[lapidi, n.lapidi], [assenti, n.assenti]]) for (const [k, r] of L) { if ((n.reg.get(k)?.rev ?? Infinity) <= r) n.reg.delete(k); if (!n.reg.has(k)) M.set(k, Math.max(r, M.get(k) ?? 0)); }
    for (const f of revocate) { for (const [k, v] of [...n.reg]) if (k.startsWith(f + '|')) { if (v.rif) n.prev.delete(v.rif); n.reg.delete(k); } n.fonti.set(f, { gen: Infinity, imp: null, pend: null, revocata: true }); }
  }
  const api = {
    get laboratorio() { return laboratorio; }, prevedi, coppie, get versione() { return structuredClone(attiva()); },
    /** Lotto di una fonte. Atomico: prima convalida, poi applica. Delta (con revisioni) oppure elenco completo; solo un elenco completo può revocare gli assenti, e un calo oltre il 50% attende una seconda lettura. */
    applica(fonte, { generazione, completa = false, lettura = null, eventi }) {
      if (!testo(fonte) || /\|/.test(fonte) || !intero(generazione) || !Array.isArray(eventi) || eventi.length > MAX_LOTTO && !completa) throw new Error('Lotto non valido.');
      const F = s.fonti.get(fonte) ?? { gen: -1, imp: null, pend: null }, r = { nuovi: 0, corretti: 0, rimossi: 0, invariati: 0, superati: 0, scartati: {}, esito: 'applicato' }, scarta = m => { r.scartati[m] = (r.scartati[m] ?? 0) + 1; }, esci = e => { r.esito = e; return r; };
      if (F.revocata) return esci('fonte revocata'); if (generazione < F.gen) return esci('generazione precedente');
      const imp = hashInputs([completa, eventi]); if (generazione === F.gen) { if (imp === F.imp) { s.ultimoCiclo = adesso(); return esci('invariato'); } return esci('generazione incoerente'); }
      const M = new Map(), visti = new Set(), ora = adesso();
      for (const e of eventi) {
        if (!testo(e?.id, 200) || !intero(e.rev)) { scarta('identità non valida'); continue; } const k = fonte + '|' + e.id, cur = M.has(k) ? M.get(k).v ?? { rev: M.get(k).rev, via: true } : s.reg.get(k), lap = s.lapidi.get(k); visti.add(k);
        if (lap != null && e.rev <= lap || e.rev < s.assenti.get(k) || cur && (cur.via ? e.rev <= cur.rev : e.rev < cur.rev)) { r.superati++; continue; }
        if (e.eliminato === true) { M.set(k, { v: null, rev: e.rev }); continue; }
        let v; try { v = voce(e, fonte, origine, ora); } catch (x) { if (!x.scarto) throw x; scarta(x.message); if (cur && !cur.via && e.rev > cur.rev) M.set(k, { v: null, rev: e.rev - 1 }); continue; } // revisione più recente non valida: il vecchio valore non è più attendibile
        if (cur && !cur.via && e.rev === cur.rev) { uguali(v, cur) ? r.invariati++ : scarta('revisione incoerente'); continue; } M.set(k, { v, rev: e.rev });
      }
      if (completa) { const miei = [...s.reg.keys()].filter(k => k.startsWith(fonte + '|')), assenti = miei.filter(k => !visti.has(k)); if (miei.length >= 10 && assenti.length > miei.length / 2 && !(F.pend && F.pend.imp === imp && lettura !== null && F.pend.lettura !== lettura)) { s.fonti.set(fonte, { ...F, pend: { imp, lettura } }); return esci('riduzione anomala'); } for (const k of assenti) M.set(k, { v: null, rev: s.reg.get(k).rev, assente: true }); }
      for (const [k, { v, rev, assente }] of M) { const o = s.reg.get(k); if (v) { o ? r.corretti++ : r.nuovi++; s.lapidi.delete(k); s.assenti.delete(k); } else { if (o) r.rimossi++; (assente ? s.assenti : s.lapidi).set(k, rev); } cambia(k, v); }
      if (M.size) { s.seq++; cache.clear(); } s.fonti.set(fonte, { gen: generazione, imp, pend: null }); s.ultimoCiclo = ora; return r;
    },
    /** Revoca dell'autorizzazione: via tutti i contributi, le previsioni collegate e ogni lotto futuro della fonte. */
    revoca(fonte) { let n = 0; for (const [k, v] of [...s.reg]) if (k.startsWith(fonte + '|')) { if (v.rif) s.prev.delete(v.rif); cambia(k, null); n++; } for (const M of [s.lapidi, s.assenti]) for (const k of [...M.keys()]) if (k.startsWith(fonte + '|')) M.delete(k); s.fonti.set(fonte, { gen: Infinity, imp: null, pend: null, revocata: true }); s.seq++; cache.clear(); return n; },
    /** Previsione registrata prima dell'esito: immutabile a ogni livello, anche dopo l'importazione di una copia. */
    registra(id, tipo, x, at, opt) { if (!testo(id, 200)) throw new Error('Identificativo della previsione mancante.'); if (s.prev.has(id)) return s.prev.get(id); if (at < adesso()) throw new Error('Previsione successiva all’inizio: non registrabile.'); const p = gela({ id, fatta: adesso(), ...prevedi(tipo, x, at, opt) }); s.prev.set(id, p); return p; },
    /** Scelta del programmatore: motivo codificato, mai una misura di tempo né un esito dell'alternativa scartata. */
    feedback({ id, rev = 0, eliminato = false, previsione = null, proposta = null, scelta = null, motivo, esito = null }) { if (!testo(id, 200) || !intero(rev)) throw new Error('Feedback non valido.'); const o = s.fb.get(id); if (o && rev <= o.rev) return false; if (!eliminato && (!MOTIVI.includes(motivo) || !['accettata', 'modificata', 'rifiutata'].includes(esito))) throw new Error('Feedback: motivo ed esito codificati obbligatori.'); s.fb.set(id, eliminato ? { rev, eliminato } : { rev, previsione: testo(previsione), proposta: testo(proposta), scelta: testo(scelta), motivo, esito }); return true; },
    riepilogoFeedback() { const V = [...s.fb.values()].filter(f => !f.eliminato), conta = k => V.reduce((m, f) => (m[f[k]] = (m[f[k]] ?? 0) + 1, m), {}); return { n: V.length, esiti: conta('esito'), motivi: conta('motivo') }; },
    /** Proposte valutate dal programmatore la cui previsione ha un esito reale. */
    proposteVerificate() { const con = new Set(TIPI70.flatMap(t => coppie(t).map(x => x.p.id))); return [...s.fb.values()].filter(f => !f.eliminato && con.has(f.previsione)).length; },
    /** Ricalcolo del candidato C dal registro. Dopo una correzione o cancellazione i coefficienti precedenti sono già stati eliminati: fino a qui vale B. */
    addestra() { const e = {}; for (const t of TIPI70) { const f = regressione(t, ordinati(t), attiva().param.emivita); if (f) s.fit[t] = prepara(f); else delete s.fit[t]; e[t] = f ? f.n : 0; } cache.clear(); return e; },
    confronta(tipo, finestra) { return confrontoAB(coppie(tipo, finestra).filter(x => x.p.b && x.p.c)); },
    /** Nuova versione solo con approvazione esplicita e, per C, con un confronto superato. */
    promuovi(tipo, scelta, { approvata = false, finestra } = {}) { if (approvata !== true) throw new Error('Promozione non approvata.'); if (!T[tipo] || !['B', 'C'].includes(scelta)) throw new Error('Scelta non valida.'); const x = api.confronta(tipo, finestra); if (scelta === 'C' && x.esito !== 'C') throw new Error('Confronto non superato: resta B (' + x.esito + ').'); s.versioni.push({ ...structuredClone(attiva()), v: s.versioni.at(-1).v + 1, da: s.attiva, scelte: { ...attiva().scelte, [tipo]: scelta }, motivo: `${tipo}: ${scelta}`, prova: x }); s.attiva = s.versioni.at(-1).v; cache.clear(); return s.attiva; },
    /** Rollback del modello: i dati non cambiano. */
    rollback(v = attiva().da) { if (!s.versioni.some(x => x.v === v)) throw new Error('Versione inesistente.'); s.attiva = v; cache.clear(); return v; },
    /** Ritorno prudente a B, senza approvazione, se sugli esiti recenti C risulta peggiore. */
    sorveglia(finestra) { const giu = TIPI70.filter(t => attiva().scelte[t] === 'C' && api.confronta(t, finestra).esito === 'B'); if (giu.length) { s.versioni.push({ ...structuredClone(attiva()), v: s.versioni.at(-1).v + 1, da: s.attiva, scelte: { ...attiva().scelte, ...Object.fromEntries(giu.map(t => [t, 'B'])) }, motivo: 'retrocessione automatica: ' + giu.join(', ') }); s.attiva = s.versioni.at(-1).v; cache.clear(); } return giu; },
    /** Dati per il pannello «Intelligenza logistica»: conteggi e misure reali, nessuna percentuale di intelligenza. */
    stato() { const ora = adesso(), eta = s.ultimoCiclo == null ? null : ora - s.ultimoCiclo; return { laboratorio, stato: eta == null ? 'mai aggiornato' : eta > 60 ? 'non aggiornato: avvisare il titolare' : eta > 30 ? 'non aggiornato' : s.reg.size < 5 ? 'apprendimento' : 'aggiornato', ultimoCiclo: s.ultimoCiclo, versione: s.attiva, scelte: { ...attiva().scelte }, aree: Object.fromEntries(TIPI70.map(t => { const L = ordinati(t), c = misure(coppie(t)); return [t, { misure: L.length, contesti: new Set(L.map(v => T[t].livelli(v.c)[T[t].proprio])).size, ultima: L.at(-1)?.t ?? null, previsioniVerificate: c.n, erroreMedio: c.n ? c.mae : null, copertura80: c.n ? c.copertura80 : null, modelloC: s.fit[t] ? 'pronto' : 'da ricalcolare' }]; })), feedback: api.riepilogoFeedback() }; },
    impronta: () => hashInputs([...s.reg.values()].sort(by)), get misure() { return s.reg.size; }, get seq() { return s.seq; },
    esporta() { const d = { schema: SCHEMA70, laboratorio, reg: [...s.reg.values()].sort(by), lapidi: [...s.lapidi], assenti: [...s.assenti], fonti: [...s.fonti].map(([k, f]) => [k, f.revocata ? { revocata: true } : f]), prev: [...s.prev.values()], fb: [...s.fb], versioni: s.versioni, attiva: s.attiva, seq: s.seq, ultimoCiclo: s.ultimoCiclo }, j = JSON.stringify(d); return JSON.stringify({ checksum: hashInputs(j), dati: j }); },
    /** Ripristino: ciò che nel frattempo è stato cancellato, corretto o revocato NON ritorna. */
    importa(t, { conserva = true } = {}) {
      let d; try { const x = JSON.parse(t); if (hashInputs(x.dati) !== x.checksum) throw 0; d = JSON.parse(x.dati); } catch { throw new Error('Copia alterata o illeggibile.'); }
      if (d.schema !== SCHEMA70 || d.laboratorio !== laboratorio) throw new Error('Copia di un altro ambiente: importazione rifiutata.');
      const n = { ...vuoto(), reg: new Map(d.reg.map(v => [v.k, v])), lapidi: new Map(d.lapidi), assenti: new Map(d.assenti), fonti: new Map(d.fonti.map(([k, f]) => [k, f.revocata ? { gen: Infinity, revocata: true } : f])), prev: new Map(d.prev.map(p => [p.id, gela(p)])), fb: new Map(d.fb), versioni: d.versioni, attiva: d.attiva, seq: d.seq, ultimoCiclo: d.ultimoCiclo };
      if (conserva) {
        togli(n, vie()); for (const [k, v] of s.reg) if (n.reg.has(k) && n.reg.get(k).rev < v.rev) n.reg.set(k, v); for (const [k, f] of s.fb) if (!(n.fb.get(k)?.rev >= f.rev)) n.fb.set(k, f);
      }
      for (const [k, p] of s.prev) n.prev.set(k, p);
      n.seq = Math.max(n.seq, s.seq) + 1; s = n; indicizza(); return s.reg.size;
    },
    /** Pubblicazione a generazioni: prima i dati, poi il puntatore. Un'interruzione lascia valida la generazione precedente. */
    async pubblica(store) { const p = (await store.get('ia70:attuale')) ?? { g: 0 }, g = p.g + 1; await store.set('ia70:vie', vie()); await store.set('ia70:' + g, api.esporta()); await store.set('ia70:attuale', { g, prec: p.g }); if (p.prec) await store.del('ia70:' + p.prec); return g; },
    async carica(store) { const p = await store.get('ia70:attuale'); for (const g of p ? [p.g, p.prec] : []) { const t = g && await store.get('ia70:' + g); if (!t) continue; try { api.importa(t); const v = await store.get('ia70:vie'); if (v) { togli(s, v); indicizza(); } return g; } catch { /* generazione corrotta: si prova la precedente */ } } return 0; },
  };
  return api;
}

const pin = (y, q, p) => (y >= q ? p * (y - q) : (1 - p) * (q - y)), tondo = x => Math.round(x * 1000) / 1000;
export const perdita = (y, q) => Q3.reduce((a, p, i) => a + pin(y, q[i], p), 0) / 3;
/** Misure di qualità su coppie {p, y}; `q` sceglie la terna di quantili. */
export function misure(C, q = p => [p.p50, p.p80, p.p90]) { const V = C.map(x => [x.y, q(x.p)]).filter(([, z]) => z && z[0] != null), n = V.length, m = f => (n ? tondo(V.reduce((a, [y, z]) => a + f(y, z), 0) / n) : null); return { n, mae: m((y, z) => Math.abs(y - z[0])), bias: m((y, z) => z[0] - y), copertura80: m((y, z) => +(y <= z[1])), copertura90: m((y, z) => +(y <= z[2])), ampiezza: m((_, z) => z[2] - z[0]), perdita: m(perdita) }; }
/** Differenza appaiata della perdita con intervallo al 95% da ricampionamento per giorni interi. Positivo = il secondo è migliore. */
export function appaiato(C, qa, qb, N = 400) { const G2 = new Map(); let base = 0; for (const { p, y, g } of C) { const a = perdita(y, qa(p)), d = a - perdita(y, qb(p)), e = G2.get(g) ?? [0, 0]; base += a; e[0] += d; e[1]++; G2.set(g, e); } const L = [...G2.values()], r = rng(70), D = []; if (!L.length) return { n: 0, giorni: 0 }; for (let i = 0; i < N; i++) { let a = 0, b = 0; for (let j = 0; j < L.length; j++) { const e = L[Math.floor(r() * L.length)]; a += e[0]; b += e[1]; } D.push(a / b); } D.sort((a, b) => a - b); const d = L.reduce((a, e) => a + e[0], 0) / C.length; return { n: C.length, giorni: L.length, diff: tondo(d), ic95: [tondo(D[Math.floor(N * 0.025)]), tondo(D[Math.floor(N * 0.975)])], guadagno: tondo(d / (base / C.length || 1)) }; }
function confrontoAB(C) {
  const b = misure(C, p => p.b), c = misure(C, p => p.c), x = appaiato(C, p => p.b, p => p.c), off = m => Math.abs(m.copertura80 - 0.8);
  return { ...x, b, c, esito: x.n < 100 || x.giorni < 14 ? 'inconcludente' : x.ic95[1] < 0 ? 'B' : x.ic95[0] > 0 && x.guadagno >= 0.02 && off(c) <= off(b) + 0.03 ? 'C' : 'inconcludente' };
}
/** Lettura delle osservazioni già presenti in Memory (memory.js): correzioni e annullamenti seguono da soli. La revisione è il numero di correzioni registrate. */
export function daMemoria(obs, origine = 'reale') {
  const rev = new Map(); for (const o of obs) if (o.tipo === 'correzione') rev.set(o.rif, (rev.get(o.rif) ?? 0) + 1);
  return obs.filter(o => T[o.tipo] && o.origine === origine).map(o => { const base = { id: o.id, rev: rev.get(o.id) ?? 0 }; return o.annullata ? { ...base, eliminato: true } : { ...base, tipo: o.tipo, origine: o.origine, verificato: true, data: o.data, ora: o.tipo === 'percorrenza' ? o.ora : o.arrivo, min: o.tipo === 'percorrenza' ? (o.guidaMin > 0 ? o.guidaMin : o.effettivi) : o.min, ...(o.tipo === 'percorrenza' ? { a: o.a, b: o.b, previsti: o.previsti } : { sede: o.sito, op: o.tipo === 'terminale' ? o.dir : o.op }), ...(o.rif70 ? { rif: o.rif70 } : {}) }; });
}
