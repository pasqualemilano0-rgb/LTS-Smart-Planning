import { RULES } from './legal.js';
import { buildModel, estimate as etaEstimate, wquantile as wq2, fasciaOf, dayType } from './eta.js';
export const SCHEMA = 'lts-sp-memory/1';
export const META = ['compagnia', 'anagrafica', 'tratta', 'profilo', 'container', 'nave', 'risorsa', 'config', 'restrizione', 'veicolo', 'booking'];
export const ORIGINI = ['reale', 'pubblica', 'stima', 'simulazione'];
const TIPI = ['permanenza', 'percorrenza', 'ritardo', 'combinazione', 'correzione', 'previsione', 'cliente', 'terminale', 'compagnia', 'anagrafica', 'tratta', 'profilo', 'container', 'recupero', 'nave', 'risorsa', 'config', 'restrizione', 'veicolo', 'compenso', 'booking'];
const norm = v => String(v ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
export const fascia = min => (min < 360 ? 'notte' : min < 720 ? 'mattina' : min < 1080 ? 'pomeriggio' : 'sera');
const tm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const hm5 = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');
/** Permanenza arrivo→partenza con passaggio della mezzanotte (massimo 24 h: partenza uguale all'arrivo = 0). */
export function dwellMinutes(arrivo, partenza) { const a = tm(arrivo), p = tm(partenza); return a == null || p == null ? null : (p - a + 1440) % 1440; }

export function wquantile(vals, w, q) {
  const o = vals.map((v, i) => [v, w[i]]).sort((a, b) => a[0] - b[0]), tot = o.reduce((s, x) => s + x[1], 0); let c = 0;
  for (const [v, x] of o) { c += x; if (c >= q * tot - 1e-9) return v; }
  return o.at(-1)?.[0] ?? null;
}
export function wstats(items, now = Date.now(), halfLifeDays = 90, prolungata = 120) {
  const v = items.map(i => i.min), w = items.map(i => Math.pow(0.5, Math.max(0, now - i.ts) / (halfLifeDays * 86400000)));
  const n = v.length; if (!n) return { n: 0 };
  const sw = w.reduce((a, b) => a + b, 0), mean = v.reduce((s, x, i) => s + x * w[i], 0) / sw, sd = Math.sqrt(v.reduce((s, x, i) => s + w[i] * (x - mean) ** 2, 0) / sw);
  const nEff = sw * sw / w.reduce((s, x) => s + x * x, 0), cv = mean ? sd / mean : 0;
  return { n, nEff: +nEff.toFixed(2), media: +mean.toFixed(1), min: Math.min(...v), max: Math.max(...v), mediana: wquantile(v, w, 0.5), p80: wquantile(v, w, 0.8), p90: wquantile(v, w, 0.9), freqProlungate: +(v.filter(x => x > prolungata).length / n).toFixed(2), attendibilita: n < 5 ? 'bassa' : n < 15 || cv > 0.6 ? 'media' : 'alta' };
}

export function memStore() { const m = new Map(); return { async get(k) { return m.get(k); }, async set(k, v) { m.set(k, v); }, async del(k) { m.delete(k); } }; }
export function idbStore(name) {
  const open = () => new Promise((res, rej) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = async (mode, f) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => { db.close(); res(r.result); }; t.onerror = () => rej(t.error); }); };
  return { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) };
}
const fnv = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };

export class Memory {
  constructor(store, { origini = ['reale'], vieta = [], now = () => Date.now(), minN = 3, quantile = 0.8, prolungata = 120 } = {}) { Object.assign(this, { store, origini, vieta, now, minN, quantile, prolungata, obs: [], seq: 0 }); }
  inval() { this._c = new Map(); this._t = null; }
  nowc() { return (this._t ??= this.now()); }
  nid() { return 'M' + ++this.seq + '-' + Math.random().toString(36).slice(2, 7); }
  async load() { this.obs = (await this.store.get('obs')) || []; this.seq = this.obs.reduce((m, o) => Math.max(m, parseInt(o.id.slice(1), 10) || 0), 0); return this; }
  async save() { this.inval(); await this.store.set('obs', this.obs); }
  async add(o) {
    if (!TIPI.includes(o.tipo) || !ORIGINI.includes(o.origine)) throw new Error('Osservazione non valida (tipo/origine).');
    if (this.vieta.includes(o.origine)) throw new Error('Origine “' + o.origine + '” non ammessa in questa memoria: nessun dato simulato nella memoria operativa.');
    const r = { ...o, id: this.nid(), ts: o.ts ?? this.now() }; this.obs.push(r); await this.save(); return r;
  }
  async registerDwell({ cliente, sito, op, modo = '', data, arrivo, partenza, formato, origine, prevista = null }) {
    const min = dwellMinutes(arrivo, partenza); if (min == null) throw new Error('Orari non validi (HH:MM).');
    const d = new Date(data + 'T00:00:00Z'); if (Number.isNaN(+d)) throw new Error('Data non valida.');
    const r = await this.add({ tipo: 'permanenza', origine, cliente: norm(cliente), sito: sito || '', op, modo: modo || '', data, arrivo, partenza, min, formato: formato || '', dir: op === 'carico' ? 'export' : 'import', giorno: d.getUTCDay(), fascia: fascia(tm(arrivo)) });
    if (prevista != null) await this.add({ tipo: 'previsione', origine, grandezza: 'permanenza', prevista, reale: min, rif: r.id });
    return r;
  }
  async correct(id, patch) {
    const o = this.obs.find(x => x.id === id); if (!o) throw new Error('Osservazione inesistente.');
    if (o.tipo === 'permanenza' && (patch.arrivo || patch.partenza)) { patch.min = dwellMinutes(patch.arrivo ?? o.arrivo, patch.partenza ?? o.partenza); if (patch.min == null) throw new Error('Orari non validi.'); patch.fascia = fascia(tm(patch.arrivo ?? o.arrivo)); }
    this.obs.push({ id: this.nid(), tipo: 'correzione', origine: o.origine, ts: this.now(), rif: id, da: { ...o }, a: patch });
    Object.assign(o, patch, { corretto: true }); await this.save(); return o;
  }
  async remove(id) { const o = this.obs.find(x => x.id === id); if (!o) return; o.annullata = true; this.obs.push({ id: this.nid(), tipo: 'correzione', origine: o.origine, ts: this.now(), rif: id, da: { ...o }, a: { annullata: true } }); await this.save(); }
  contaminati() { return this.obs.filter(o => !o.annullata && this.vieta.includes(o.origine)).length; }
  live(tipo) { return this.obs.filter(o => o.tipo === tipo && !o.annullata && this.origini.includes(o.origine)); }
  /** Stima permanenza dal livello più specifico con almeno minN osservazioni. null se la memoria non è sufficiente: nessun valore inventato. */
  dwellEstimate(t) {
    this._c ||= new Map();
    const key = [t.cliente, t.destinazione, t.operazione, t.data, t.formato, Math.floor(((t.start ?? 0) % 1440) / 60)].join('|');
    if (this._c.has(key)) return this._c.get(key);
    const v = this._dwell(t); this._c.set(key, v); return v;
  }
  _dwell(t) {
    const cl = norm(t.cliente), op = t.operazione || 'scarico', d = new Date(t.data + 'T00:00:00Z').getUTCDay(), f = fascia(((t.start ?? 0) % 1440 + 1440) % 1440);
    const all = this.live('permanenza').filter(o => o.cliente === cl); if (!all.length) return null;
    const lv = [['cliente+sito+op+giorno+fascia+formato', o => o.sito === t.destinazione && o.op === op && o.giorno === d && o.fascia === f && o.formato === t.formato], ['cliente+sito+op+fascia', o => o.sito === t.destinazione && o.op === op && o.fascia === f], ['cliente+sito+op', o => o.sito === t.destinazione && o.op === op], ['cliente+op', o => o.op === op], ['cliente', () => true]];
    for (const [name, f2] of lv) { const items = all.filter(f2); if (items.length >= this.minN) { const s = wstats(items, this.nowc(), 90, this.prolungata); return { min: Math.ceil(s[this.quantile >= 0.9 ? 'p90' : 'p80']), source: 'appreso', livello: name, ...s }; } }
    return null;
  }
  portCongestion(p) { this._c ||= new Map(); const k = 'P' + p; if (this._c.has(k)) return this._c.get(k); const v = this._port(p); this._c.set(k, v); return v; }
  _port(p) { const it = this.live('ritardo').filter(o => o.causa === 'porto' && o.porto === p); if (it.length < this.minN) return null; return Math.max(0, Math.round(it.reduce((s, o) => s + o.minuti, 0) / it.length)); }
  async registerTerminal(o) {
    const min = dwellMinutes(o.arrivo, o.uscita); if (min == null || !o.sito) throw new Error('Dati terminal non validi (sito, arrivo, uscita).');
    const d = new Date(o.data + 'T00:00:00Z').getUTCDay(); return this.add({ tipo: 'terminale', origine: o.origine, sito: o.sito, data: o.data, giorno: d, arrivo: o.arrivo, uscita: o.uscita, min, fascia: fascia(tm(o.arrivo)), nota: o.nota || '', dir: o.dir || '', kind: o.kind || '' });
  }
  termStats(id, dir) {
    const it = this.live('terminale').filter(o => o.sito === id && (!dir || o.dir === dir)), out = { id, tutte: wstats(it, this.nowc(), 90, this.prolungata), fasce: {} };
    for (const f of ['notte', 'mattina', 'pomeriggio', 'sera']) { const s = it.filter(o => o.fascia === f); if (s.length) out.fasce[f] = wstats(s, this.nowc(), 90, this.prolungata); }
    const ok = Object.entries(out.fasce).filter(([, s]) => s.n >= this.minN).sort((a, b) => a[1].media - b[1].media);
    out.convenienti = ok.map(([f, s]) => ({ fascia: f, media: s.media, p80: s.p80, n: s.n })); out.critiche = it.filter(o => o.nota).slice(-5).map(o => o.nota); return out;
  }
  termExtra(id, time, base, dir) {
    this._c ||= new Map(); const f = fascia(((time % 1440) + 1440) % 1440), k = 'X' + id + f + '|' + base + (dir || ''); if (this._c.has(k)) return this._c.get(k);
    const s0 = this.live('terminale').filter(o => o.sito === id && o.fascia === f), sd = dir ? s0.filter(o => o.dir === dir) : s0, s = sd.length >= this.minN ? sd : s0, v = s.length >= this.minN ? Math.max(0, Math.ceil(wstats(s, this.nowc(), 90, this.prolungata).p80) - base) : null;
    this._c.set(k, v); return v;
  }
  async registerCompenso({ dir, autista = '', importo, km = 0, vuotoKm = 0, data, origine = 'reale' }) { if (!['import', 'export'].includes(dir) || !(importo >= 0)) throw new Error('Compenso non valido.'); return this.add({ tipo: 'compenso', origine, dir, autista, importo: +importo, km: +km, vuotoKm: +vuotoKm, data: data || '' }); }
  /** Statistiche separate IMPORT/EXPORT: ritiro, percorrenza, permanenza, riconsegna, congestione, km a vuoto, compensi. */
  dirStats(dir) {
    const m = a => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null), L = t => this.live(t).filter(o => o.dir === dir);
    const term = L('terminale'), perm = this.live('permanenza').filter(o => (o.op === 'carico' ? 'export' : 'import') === dir), comp = L('compenso'), perc = L('percorrenza');
    return { dir, permanenzaCliente: { n: perm.length, min: m(perm.map(o => o.min)) }, terminal: { n: term.length, min: m(term.map(o => o.min)) }, percorrenze: { n: perc.length, min: m(perc.map(o => o.effettivi ?? o.min).filter(v => v != null)) }, compensi: { n: comp.length, medio: m(comp.map(o => o.importo)), kmVuoto: m(comp.map(o => o.vuotoKm)) } };
  }
  /** ETA probabile/prudenziale per flusso e stato del container: usa le sole osservazioni del flusso se sufficienti (≥ minN sulla tratta), altrimenti ripiega sul complessivo e lo dichiara. */
  etaFlow(a, b, base, when, { dir, pienoVuoto, ...opt } = {}) {
    const all = this.live('percorrenza').filter(o => o.previsti > 0 && o.effettivi > 0), on = o => (o.a === a && o.b === b) || (o.a === b && o.b === a);
    const sel = all.filter(o => (!dir || o.dir === dir) && (!pienoVuoto || o.pienoVuoto === pienoVuoto)), use = sel.filter(on).length >= this.minN ? sel : all;
    const M = buildModel(use, { now: this.now(), ...opt }), e = etaEstimate(M, a, b, base, when, opt);
    const att = !e || e.n >= 12 ? (e?.n >= 12 ? 'alta' : 'nessuna') : e.n >= 6 ? 'media' : e.n >= 3 ? 'bassa' : 'nessuna';
    return { ...e, attendibilita: att, flusso: use === sel && (dir || pienoVuoto) ? [dir, pienoVuoto].filter(Boolean).join('/') : 'complessivo', ripiego: use !== sel && !!(dir || pienoVuoto) };
  }
  async registerWait({ sito, kind, dir, data, arrivo, uscita, origine = 'reale', nota = '' }) {
    if (!['terminal', 'deposito', 'terminal_esterno'].includes(kind) || !['import', 'export'].includes(dir)) throw new Error('Attesa: indicare tipo struttura e flusso.');
    return this.registerTerminal({ sito, data, arrivo, uscita, origine, nota, dir, kind });
  }
  /** Attese medie per tipo di struttura (terminal portuale / deposito esterno) e flusso. */
  waitStats(kind, dir) { const it = this.live('terminale').filter(o => o.kind === kind && (!dir || o.dir === dir)); return { n: it.length, media: it.length ? Math.round(it.reduce((s, o) => s + o.min, 0) / it.length) : null, ...(it.length ? { p80: wstats(it, this.nowc(), 90, this.prolungata).p80 } : {}) }; }
  async registerCombo({ firma, dir, esito, kmVuoto = 0, nota = '', origine = 'reale' }) { if (!firma || !/^(ok|riuscit|positiv|inefficien|fallit|negativ)/i.test(esito || '')) throw new Error('Combinazione: firma ed esito (riuscita/inefficiente) obbligatori.'); return this.add({ tipo: 'combinazione', origine, firma, dir: dir || '', esito, kmVuoto: +kmVuoto || 0, nota }); }
  comboReport() { const m = {}; for (const o of this.live('combinazione')) { const g = (m[o.firma] ||= { firma: o.firma, riuscite: 0, inefficienti: 0, kmVuoto: 0 }); if (/inefficien|fallit|negativ/i.test(o.esito)) g.inefficienti++; else g.riuscite++; g.kmVuoto += o.kmVuoto || 0; } return Object.values(m).map(g => ({ ...g, tasso: g.riuscite / (g.riuscite + g.inefficienti) })).sort((a, b) => b.tasso - a.tasso); }
  dhStats() { const it = this.live('permanenza').filter(o => o.modo === 'dh' || /sgancio|aggancio/.test(o.modo || '')); return { n: it.length, media: it.length ? Math.round(it.reduce((s, o) => s + o.min, 0) / it.length) : null }; }
  termHook() { return (id, time, base, dir) => this.termExtra(id, time, base, dir); }
  catalog(tipo, key) { const m = new Map(); for (const o of this.obs) if (o.tipo === tipo && !o.annullata) m.set(o[key], o.dati); return [...m.values()]; }
  async setCatalog(tipo, key, dati, origine = 'stima') { return this.add({ tipo, origine, [key]: dati.id, dati }); }
  async purge(tipo) { const ids = this.obs.filter(o => o.tipo === tipo && !o.annullata).map(o => o.id); for (const o of this.obs) if (ids.includes(o.id)) o.annullata = true; await this.save(); return ids.length; }
  async registerRecovery({ cliente, giorni, origine = 'reale', container = '' }) { if (!(giorni >= 0)) throw new Error('Giorni non validi.'); return this.add({ tipo: 'recupero', origine, cliente: norm(cliente), giorni: +giorni, container }); }
  recoveryDays(cliente) { const v = this.live('recupero').filter(o => o.cliente === norm(cliente)).map(o => o.giorni).sort((a, b) => a - b); return v.length >= this.minN ? { n: v.length, giorni: v[Math.floor((v.length - 1) / 2)] } : { n: v.length, giorni: null }; }
  comboStats(firma) { const v = this.live('combinazione').filter(o => o.firma === firma && o.esito); const ok = v.filter(o => /ok|riuscit|positiv/i.test(o.esito)).length; return { n: v.length, ok, tasso: v.length ? ok / v.length : null }; }
  async registerRoute({ a, b, previsti, effettivi, ora, data, origine = 'reale', ...rest }) {
    if (!a || !b || a === b) throw new Error('Origine e destinazione non valide.'); if (!(+effettivi > 0) || !(+previsti > 0)) throw new Error('Tempi non validi.');
    if (ora && !/^\d{1,2}:\d{2}$/.test(ora)) throw new Error('Orario non valido.'); if (data && Number.isNaN(Date.parse(data + 'T00:00:00Z'))) throw new Error('Data non valida.');
    const num = k => (rest[k] === '' || rest[k] == null || !Number.isFinite(+rest[k]) ? undefined : +rest[k]), o = { tipo: 'percorrenza', origine, a, b, previsti: +previsti, effettivi: +effettivi, ora: ora || undefined, data: data || undefined, giorno: data ? new Date(data + 'T00:00:00Z').getUTCDay() : undefined, pienoVuoto: rest.pienoVuoto || undefined, dir: rest.dir || undefined, km: num('km'), guidaMin: num('guidaMin'), soste: num('soste'), ritardo: num('ritardo'), pedaggio: num('pedaggio'), litri: num('litri'), mezzo: rest.mezzo || undefined, fonte: rest.fonte || 'inserimento manuale', attendibilita: rest.attendibilita || 'media' };
    return this.add(o);
  }
  etaModel(opt = {}) { const k = 'E' + this.obs.length + JSON.stringify(opt); if (this._em?.k !== k) this._em = { k, M: buildModel(this.live('percorrenza').filter(o => o.previsti > 0 && o.effettivi > 0), { now: this.now(), ...opt }) }; return this._em.M; }
  etaEstimate(a, b, base, when, opt) { return etaEstimate(this.etaModel(), a, b, base, when, opt); }
  /** Hook per il motore: quantile q del rapporto effettivi/previsti per tratta (solo con ≥minN osservazioni), altrimenti valore invariato. */
  etaHook(q = 0.8) { return (a, b, v) => { const M = this.etaModel(), g = M.get(a + '>' + b) || M.get(b + '>' + a); return g && g.rs.length >= this.minN && v > 0 ? v * wq2(g.rs, g.ws, q) : v; }; }
  /** V6.8 ETA contestuale: direzione, giorno, fascia, flusso e pieno/vuoto dove noti; altrimenti il livello più generale con ≥minN osservazioni REALI. La direzione inversa è solo un ripiego dichiarato (affidabilità bassa) e non accorcia mai il tempo previsto. */
  /** P80/P90 corretti per campione finito (numerosità efficace): con poche prove il quantile grezzo sarebbe ottimista. */
  etaInfo(a, b, base, when = {}) {
    if (!(base > 0)) return { min: base, fonte: 'stima', livello: 'nessuno', n: 0, affidabilita: 'nessuna' };
    const { at, dir, pv } = when ?? {}, giorno = at == null ? null : Math.floor(at / 1440), ora = at == null ? undefined : hm5(at - giorno * 1440), dow = giorno == null ? null : (giorno + 4) % 7; this._c ||= new Map();
    const f = at == null ? '' : fascia(at - giorno * 1440) + (dow === 0 ? 'f' : dow === 6 ? 's' : ''), key = ['I', a, b, f, dir, pv].join('|'); let r = this._c.get(key);
    if (!r) {
      let T = this._c.get('IT'); if (!T) { T = new Map(); for (const o of this.live('percorrenza')) if (o.previsti > 0 && o.effettivi > 0) { const k = o.a + '>' + o.b; T.has(k) ? T.get(k).push(o) : T.set(k, [o]); } this._c.set('IT', T); }
      const oss = [...(T.get(a + '>' + b) ?? [])], prova = (L, x, y, w) => { if (L.length < this.minN) return null; const M = buildModel(L.map(o => ({ ...o, effettivi: o.guidaMin > 0 ? o.guidaMin : o.effettivi })), { now: this.nowc() }), k = x + '>' + y, F = w && ora ? k + '|' + fasciaOf(at - giorno * 1440) : '';
        for (const [q, n, lv] of [[F && F + '|' + dayType(dow), 6, 'tratta×fascia×giorno'], [F, 6, 'tratta×fascia'], [k, this.minN, 'tratta']]) { const g = q && M.get(q); if (g && g.rs.length >= n) return { g, lv }; } return null; };
      const sel = oss.filter(o => (!dir || o.dir === dir) && (!pv || o.pienoVuoto === pv)), v = (dir || pv ? prova(sel, a, b, true) : null), w = v ?? prova(oss, a, b, true), z = w ? null : prova(T.get(b + '>' + a) ?? [], b, a, false), h = w ?? z;
      r = h ? { q: [0.5, 0.8, 0.9].map(p => wq2(h.g.rs, h.g.ws, p === 0.5 ? p : Math.min(1, p * (1 + h.g.ws.reduce((x, y) => x + y * y, 0) / h.g.ws.reduce((x, y) => x + y, 0) ** 2)))).map(x => (z ? Math.max(1, x) : x)), n: h.g.rs.length, scartate: h.g.anomalie, livello: z ? 'direzione inversa' : h.lv + (v ? ' · ' + [dir, pv].filter(Boolean).join('/') : ''), affidabilita: z ? 'bassa' : h.g.rs.length >= 12 ? 'alta' : h.g.rs.length >= 6 ? 'media' : 'bassa', ultima: (z ? T.get(b + '>' + a) : oss).map(o => o.data).filter(Boolean).sort().at(-1) ?? null } : { q: null, n: oss.length };
      this._c.set(key, r);
    }
    if (!r.q) return { min: base, p50: base, p80: Math.round(base * 1.2), p90: Math.round(base * 1.4), n: r.n, livello: 'nessuno', fonte: 'stima', affidabilita: 'nessuna', ultima: null };
    const [p50, p80, p90] = r.q.map(x => Math.round(base * x)); return { min: p80, p50, p80, p90, n: r.n, scartate: r.scartate, livello: r.livello, fonte: r.livello === 'direzione inversa' ? 'stima da direzione inversa' : 'osservazioni reali', affidabilita: r.affidabilita, ultima: r.ultima };
  }
  /** Hook contestuale del motore. `prudente`: senza misure usa il margine dichiarato (+20% a P80, +40% a P90) invece del valore di tabella. */
  etaCtx(q = 0.8, { prudente = false } = {}) { const k = q >= 0.9 ? 'p90' : q <= 0.5 ? 'p50' : 'p80', h = (a, b, v, when) => { const e = this.etaInfo(a, b, v, when); return e.fonte === 'stima' && !prudente ? v : e[k] ?? v; }; h.ctx = true; return h; }
  dwellHook() { return t => this.dwellEstimate(t); }
  travelRatio(a, b) {
    this._c ||= new Map(); const k = 'T' + (a < b ? a + '|' + b : b + '|' + a);
    if (this._c.has(k)) return this._c.get(k);
    const v = this._ratio(a, b); this._c.set(k, v); return v;
  }
  _ratio(a, b) {
    const it = this.live('percorrenza').filter(o => (o.a === a && o.b === b) || (o.a === b && o.b === a)); if (it.length < this.minN) return null;
    const w = it.map(o => Math.pow(0.5, Math.max(0, this.nowc() - o.ts) / (90 * 86400000))), sw = w.reduce((s, x) => s + x, 0);
    return Math.min(3, Math.max(0.5, it.reduce((s, o, i) => s + w[i] * (o.effettivi / o.previsti), 0) / sw));
  }
  adjHook() { return (a, b, v) => v * (this.travelRatio(a, b) ?? 1); }
  accuracy(grandezza = 'permanenza') {
    const it = this.live('previsione').filter(o => o.grandezza === grandezza); if (!it.length) return null;
    return { n: it.length, mae: +(it.reduce((s, o) => s + Math.abs(o.prevista - o.reale), 0) / it.length).toFixed(1), bias: +(it.reduce((s, o) => s + (o.prevista - o.reale), 0) / it.length).toFixed(1) };
  }
  /** Ricorrenze: cliente/giorno/fascia con permanenze prolungate frequenti (n≥minN). */
  ricorrenze() {
    const g = {}; for (const o of this.live('permanenza')) { const k = `${o.cliente}|${o.giorno}|${o.fascia}`; (g[k] ||= []).push(o); }
    return Object.entries(g).filter(([, a]) => a.length >= this.minN).map(([k, a]) => ({ chiave: k, n: a.length, freqProlungate: +(a.filter(o => o.min > this.prolungata).length / a.length).toFixed(2) })).filter(r => r.freqProlungate >= 0.5);
  }
  statsFor(cliente) { const cl = norm(cliente); return ['carico', 'scarico'].map(op => ({ op, ...wstats(this.live('permanenza').filter(o => o.cliente === cl && o.op === op), this.now(), 90, this.prolungata) })); }
  summary() {
    const c = {}; for (const o of this.obs.filter(x => !x.annullata && !META.includes(x.tipo) && !this.vieta.includes(x.origine))) { c[o.tipo] ||= {}; c[o.tipo][o.origine] = (c[o.tipo][o.origine] || 0) + 1; }
    return { totale: this.obs.filter(o => !o.annullata && !META.includes(o.tipo) && !this.vieta.includes(o.origine)).length, perTipo: c, accuratezza: this.accuracy(), ricorrenze: this.ricorrenze() };
  }
  async snapshot(label = '') {
    const vs = (await this.store.get('versions')) || [], v = { id: 'v' + (vs.length ? +vs.at(-1).id.slice(1) + 1 : 1), label, ts: this.now(), n: this.obs.length, data: JSON.stringify(this.obs) };
    vs.push(v); await this.store.set('versions', vs.slice(-10)); return { id: v.id, label, ts: v.ts, n: v.n };
  }
  async versions() { return ((await this.store.get('versions')) || []).map(({ id, label, ts, n }) => ({ id, label, ts, n })); }
  async restore(id) {
    const vs = (await this.store.get('versions')) || [], v = vs.find(x => x.id === id); if (!v) throw new Error('Versione inesistente.');
    await this.snapshot('automatico prima del ripristino'); this.obs = JSON.parse(v.data); await this.save(); return this.obs.length;
  }
  exportJSON() { const obs = this.obs; return JSON.stringify({ formato: SCHEMA, creato: new Date(this.now()).toISOString(), regoleNormative: RULES.version, checksum: fnv(JSON.stringify(obs)), obs }); }
  async importJSON(text, mode = 'merge') {
    let j; try { j = JSON.parse(text); } catch { throw new Error('File non valido.'); }
    if (j?.formato !== SCHEMA || !Array.isArray(j.obs)) throw new Error('Formato memoria non supportato.');
    if (j.checksum !== fnv(JSON.stringify(j.obs))) throw new Error('Checksum non valido: file alterato o corrotto.');
    for (const o of j.obs) if (o && this.vieta.includes(o.origine)) throw new Error('Il file contiene osservazioni con origine non ammessa (' + o.origine + '): importazione rifiutata.');
    for (const o of j.obs) if (!o || typeof o.id !== 'string' || !TIPI.includes(o.tipo) || !ORIGINI.includes(o.origine) || !Number.isFinite(o.ts)) throw new Error('Osservazione non valida nel file.');
    await this.snapshot('automatico prima dell’importazione');
    if (mode === 'replace') this.obs = j.obs; else { const ids = new Set(this.obs.map(o => o.id)); this.obs.push(...j.obs.filter(o => !ids.has(o.id))); }
    this.seq = this.obs.reduce((m, o) => Math.max(m, parseInt(o.id.slice(1), 10) || 0), 0); await this.save(); return this.obs.length;
  }
}
