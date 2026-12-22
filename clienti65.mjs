/** Customer Intelligence V1.0 — catalogo aziendale in sola lettura (lts-shared-maps · list). Solo in memoria: link e tariffe non vengono mai salvati. */
import { normKey } from './lts-adapter.mjs';
import { wstats } from './memory.js';

export const LIMITE = 500, VALIDITA_MS = 86400000;
const piega = v => normKey(v).normalize('NFD').replace(/\p{M}/gu, '');
const unito = v => piega(v).replace(/[^\p{L}\p{N}]+/gu, '');
// Nell'indirizzo i separatori restano: «Via Roma 1/2» non è «Via Roma 12».
const via = v => piega(v).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const chiaveCliente = (n, c) => unito(n) + '|' + unito(c);
export const chiaveSede = (n, c, a) => chiaveCliente(n, c) + '|' + via(a);

const PIENI = ['google.com', 'www.google.com', 'google.it', 'www.google.it'], MAPS = ['maps.google.com', 'maps.google.it'];
/** Stesse regole di checkedGoogleMapsUrl del Registro; restituisce il link originale, mai risolto né completato. */
export function linkMaps(v) {
  if (typeof v !== 'string' || v.length > 4096 || !/^https:\/\/[^\s<>"\\]+$/i.test(v)) return null;
  let u; try { u = new URL(v); } catch { return null; }
  if (u.username || u.password || u.port) return null;
  const h = u.hostname, p = u.pathname, mappe = p === '/maps' || p.startsWith('/maps/');
  return (PIENI.includes(h) && mappe) || (MAPS.includes(h) && (p === '/' || mappe))
    || (h === 'maps.app.goo.gl' && /^\/[\w-]+\/?$/.test(p)) || (h === 'goo.gl' && /^\/maps\/[\w-]+\/?$/.test(p)) ? v : null;
}

const testo = (v, max) => (typeof v === 'string' && v.length <= max ? v.trim() : null);
/** Valida la risposta. null = catalogo non utilizzabile (assente, malformato, oltre il limite): mai trattato come elenco vuoto. */
export function pulisciCatalogo(resp) {
  if (!Array.isArray(resp?.customers) || resp.customers.length > LIMITE) return null;
  const righe = new Map(), varianti = []; let scartate = 0, linkNonValidi = 0;
  for (const c of resp.customers) {
    const name = testo(c?.name, 500), city = testo(c?.city, 500), address = testo(c?.address, 1000);
    if (!name || !city || address === null || !['google_maps_link', 'manual'].includes(c.source)) { scartate++; continue; }
    const atteso = c.source === 'google_maps_link', mapsUrl = atteso ? linkMaps(c.mapsUrl) : null;
    const link = mapsUrl ? 'valido' : atteso || c.mapsUrl ? 'non valido' : 'assente';
    if (link === 'non valido') linkNonValidi++;
    const chiave = chiaveSede(name, city, address), o = righe.get(chiave);
    if (!o) { righe.set(chiave, { name, city, address, mapsUrl, link, source: c.source, chiave, cliente: chiaveCliente(name, city), citta: unito(city), via: via(address) }); continue; }
    varianti.push({ name, city, address });
    if (o.link === 'in conflitto' || !mapsUrl || mapsUrl === o.mapsUrl) continue;
    if (o.mapsUrl) Object.assign(o, { mapsUrl: null, link: 'in conflitto' }); else Object.assign(o, { mapsUrl, link, source: c.source });
  }
  return { righe: [...righe.values()], varianti, scartate, linkNonValidi, stato: scartate ? 'parziale' : 'completo' };
}

/** Il catalogo elenca questa sede, oppure il suo cliente senza specificare la sede. */
export const inCatalogo = (l, righe) => { const k = chiaveSede(l.cliente, l.citta, l.indirizzo), c = chiaveCliente(l.cliente, l.citta); return righe.some(r => (r.via ? r.chiave === k : r.cliente === c)); };
/** Proponibile in ricerca e nuovi viaggi: né rimossa dal catalogo, né nota dai soli archivi. */
export const sedeAttiva = l => !l.rimossa && !l.nonVerificata;
/** Sedi che determinano la tariffa: con un container dal magazzino vale il ritiro dell'ordine, non il magazzino. */
export const sediTariffa = t => [t.mag64 && t.ritiro === t.mag64.magazzino ? t.mag64.ritiroPrima : t.ritiro, t.destinazione];

/** Associa una sede locale al catalogo. Unisce solo grafie equivalenti; ogni altra somiglianza chiede conferma. */
export function associa(loc, cat, conferme = {}) {
  if (!cat) return { stato: 'non disponibile' };
  const cliente = chiaveCliente(loc.cliente, loc.citta), citta = unito(loc.citta), v = via(loc.indirizzo), k = cliente + '|' + v, scelta = conferme[loc.id] ?? {};
  const riga = cat.righe.find(r => r.chiave === k);
  if (riga) return { stato: riga.via ? 'catalogo' : 'cliente', riga };
  const uguale = scelta.uguale && cat.righe.find(r => r.id === scelta.uguale);
  if (uguale) return { stato: 'confermata', riga: uguale };
  const candidate = cat.righe.filter(r => r.via && !scelta.diverse?.includes(r.id) && (r.cliente === cliente || (v && r.citta === citta && r.via === v)));
  if (candidate.length) return { stato: 'da confermare', candidate };
  const solo = cat.righe.find(r => !r.via && r.cliente === cliente);
  return solo ? { stato: 'cliente', riga: solo } : { stato: loc.rimossa ? 'rimossa' : 'assente' };
}

/** Compenso previsto da tariffa LTS. Solo 'valida' alimenta i calcoli; 0 € è un importo valido. */
export function compenso(loc, live, riga = null, ora = Date.now()) {
  if (!live?.idx || !loc?.cliente) return { stato: 'non collegata', euro: null };
  const chiavi = [[loc.cliente, loc.citta], ...(riga ? [[riga.name, riga.city]] : [])].map(x => x.map(normKey).join('|'));
  const k = chiavi.find(x => live.idx.fares.has(x)) ?? chiavi[0], c = live.idx.fares.get(k) ?? null, m = live.tariffe?.meta.get(k) ?? {};
  const stato = m.conflitto ? 'in conflitto' : c === null ? (live.tariffe?.parziale ? 'non verificabile' : 'mancante')
    : ora - Date.parse(live.verificato ?? live.importedAt) > VALIDITA_MS ? 'non aggiornata' : 'valida';
  return { stato, euro: c === null ? null : c / 100, revisione: m.revision ?? null, aggiornata: m.updatedAt ?? null, firma: m.firma ?? null };
}

const riassumi = (oss, mem) => { const s = wstats(oss, mem.now(), 90, mem.prolungata), ts = Math.max(...oss.map(o => o.ts)); return { n: oss.length, basta: oss.length >= mem.minN, da: s.mediana, a: s.p90, attendibilita: s.attendibilita, ultima: ts, vecchia: mem.now() - ts > 180 * 86400000 }; };
/** Tempi osservati della sola sede, da registrazioni reali. Percorrenze separate per tratta; attesa e carico/scarico non si scindono se registrati insieme. */
export function tempi(mem, id) {
  const reali = t => mem.live(t).filter(o => o.origine === 'reale'), perm = reali('permanenza').filter(o => o.sito === id && o.min > 0), out = [];
  for (const op of ['carico', 'scarico']) { const o = perm.filter(x => x.op === op); if (o.length) out.push({ tipo: 'permanenza', op, ...riassumi(o, mem) }); }
  const att = reali('terminale').filter(o => o.sito === id && o.min >= 0); if (att.length) out.push({ tipo: 'attesa', ...riassumi(att, mem) });
  const tr = new Map(); for (const o of reali('percorrenza')) if ((o.a === id || o.b === id) && o.effettivi > 0) { const x = o.a === id ? o.b : o.a; (tr.get(x) ?? tr.set(x, []).get(x)).push({ min: o.effettivi, ts: o.ts }); }
  for (const [altra, o] of [...tr].sort((a, b) => b[1].length - a[1].length).slice(0, 5)) out.push({ tipo: 'percorrenza', altra, ...riassumi(o, mem) });
  return { righe: out, imp: perm.filter(o => o.dir === 'import').length, exp: perm.filter(o => o.dir === 'export').length };
}
/** Compenso maturato: solo viaggi completati, una volta ciascuno. */
export function maturato(trips, id) {
  const v = [...new Map(trips.filter(t => t.esec === 'completato' && sediTariffa(t).includes(id)).map(t => [t.id, t])).values()], con = v.filter(t => t.valore != null && t.valore !== '');
  return { viaggi: v.length, senzaImporto: v.length - con.length, euro: con.reduce((s, t) => s + +t.valore, 0) };
}
/** Viaggi da eseguire con compenso preso da una tariffa LTS non più affidabile. */
export const inaffidabili = (trips, stato) => trips.filter(t => t.vlts && t.valore != null && t.esec !== 'completato' && !['valida', 'non collegata'].includes(stato(t)));

const FONTE = { catalogo: ['ok', 'Catalogo aziendale'], confermata: ['ok', 'Catalogo aziendale · associata da te'], cliente: ['te', 'Cliente nel catalogo, sede non specificata'], 'da confermare': ['wa', 'Da confermare'], assente: ['gy', 'Non presente nel catalogo aziendale'], rimossa: ['wa', 'Rimossa dal catalogo aziendale'], 'non disponibile': ['wa', 'Catalogo aziendale non disponibile'] };
export function carta({ loc, ass, comp, tmp, mat, cat, verificato, statoSync, eur, nome, esc, chip6 }) {
  const r = ass.riga, p = (k, v) => `<div><small>${k}</small>${v}</div>`, giorno = t => new Date(t).toLocaleDateString('it-IT');
  const archivio = loc.fonte === 'lts' ? 'Archivio autisti (fonte secondaria)' : 'Inserita a mano';
  const link = r?.mapsUrl ? `<a href="${esc(r.mapsUrl)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Apri in Google Maps</a>` : r?.link === 'non valido' ? 'Link ricevuto non valido: non apribile' : r?.link === 'in conflitto' ? 'Link diversi per la stessa sede: correggere in LTS' : 'Non disponibile';
  const T = x => (x.basta ? `<b>${x.da}–${x.a} min</b>` : 'Dati insufficienti') + ` · ${x.n} misure · attendibilità ${esc(x.attendibilita)} · ultima ${giorno(x.ultima)}${x.vecchia ? ' (da aggiornare)' : ''}`;
  const nomeT = x => (x.tipo === 'permanenza' ? `Permanenza ${x.op} (attesa inclusa)` : x.tipo === 'attesa' ? 'Attesa' : 'Percorrenza ' + esc(nome(x.altra)));
  return `<section class="card" id="ci-card"><h2>${esc(loc.cliente || loc.nome)}</h2><p class="ch6">${chip6(...FONTE[ass.stato])}</p>
  <div class="vgrid">${p('Sede', esc([loc.indirizzo || (r?.address ?? ''), loc.citta].filter(Boolean).join(', ') || '—'))}${ass.stato === 'confermata' ? p('Scheda aziendale', esc([r.name, r.address, r.city].join(', '))) : ''}${p('Google Maps', link)}
  ${p('Compenso previsto', (comp.euro === null ? '—' : `<b>${eur(comp.euro)}</b>`) + ' · tariffa ' + esc(comp.stato) + (comp.revisione != null ? ' · revisione ' + esc(comp.revisione) : '') + (Number.isFinite(Date.parse(comp.aggiornata)) ? ' del ' + giorno(comp.aggiornata) : ''))}
  ${p('Compenso maturato', mat.viaggi ? `${eur(mat.euro)} su ${mat.viaggi} viaggi completati${mat.senzaImporto ? ` · ${mat.senzaImporto} senza importo` : ''}` : 'Nessun viaggio completato')}
  ${p('Fonte', (['catalogo', 'confermata', 'cliente'].includes(ass.stato) ? 'Catalogo aziendale LTS' : archivio) + (verificato ? ' · verificata ' + esc(new Date(verificato).toLocaleString('it-IT')) : '') + (cat?.stato === 'parziale' ? ` · catalogo parziale (${cat.scartate} schede non valide)` : ''))}
  ${tmp.righe.map(x => p(nomeT(x), T(x))).join('') || p('Tempi', 'Nessuna misura reale registrata')}
  ${p('Import/export', `Osservati: ${tmp.imp} import, ${tmp.exp} export · compatibilità dichiarata: non presente nelle fonti`)}</div>
  ${statoSync}${comp.stato === 'valida' || comp.stato === 'non collegata' ? '' : '<p class="err">Tariffa non affidabile: il compenso non viene proposto nei viaggi.</p>'}
  ${ass.candidate ? `<h3>È la stessa sede?</h3><ul class="slist">${ass.candidate.map(c => `<li><div class="sn"><b>${esc(c.name)}</b><small class="note">${esc([c.address, c.city].join(', '))}</small></div><div class="row"><button type="button" class="btn alt sm" data-ci-si="${esc(c.id)}">Stessa sede</button><button type="button" class="btn alt sm" data-ci-no="${esc(c.id)}">Sede diversa</button></div></li>`).join('')}</ul>` : ''}
  <p class="note">Intervalli prudenziali: mediana–P90 delle misure reali. Lo storico osservato non è un’autorizzazione. Il catalogo LTS non fornisce identificativi né coordinate.</p></section>`;
}

/** Collegamento con lo stato dell'app: nessun archivio proprio; le conferme locali contengono solo id di sede. */
export function creaClienti(X) {
  const { S, blocchi, nome, eur, esc, chip6, form, render } = X;
  const conferme = () => X.MEM.catalog('config', 'cid').find(c => c.id === 'ci65')?.sedi ?? {}, scheda = l => { const a = associa(l, S.live?.catalogo); return ['catalogo', 'non disponibile'].includes(a.stato) ? a : associa(l, S.live.catalogo, conferme()); };
  const compensoDi = l => compenso(l, S.live, S.live ? scheda(l).riga : null);
  const diViaggio = t => { const l = sediTariffa(t).map(id => S.locations.find(x => x.id === id)).find(x => x?.cliente); return l ? compensoDi(l) : { stato: 'non collegata', euro: null }; };
  const scelta = () => (S.locations.find(l => l.id === form().ci) ?? S.locations.find(l => l.tipo === 'cliente') ?? S.locations[0])?.id;
  /** Ultimo aggiornamento completo e dati da verificare. */
  function stato() {
    const L = S.live, u = 'Ultimo aggiornamento completo: <b>' + (X.ultimo ? esc(new Date(X.ultimo).toLocaleString('it-IT')) : 'mai') + '</b>';
    if (!L) return `<p class="note" id="ci-stato">${u} · catalogo aziendale non caricato, dati da verificare: accedi a LTS per aggiornarlo.</p>`;
    const i = X.sync.info(), incompleta = L.partial || (!X.sync.busy && (i.lastTry ?? 0) > Date.parse(L.verificato));
    const sedi = S.locations.filter(l => l.tipo === 'cliente' && (!sedeAttiva(l) || ['da confermare', 'non disponibile'].includes(scheda(l).stato) || compensoDi(l).stato !== 'valida')).length, importi = S.trips.filter(t => t.tfirma && t.valore == null).length;
    const perche = X.offline ? 'Offline' : incompleta ? 'Ultima sincronizzazione non completa' : '', parti = [sedi && sedi + ' sedi da verificare', importi && importi + ' viaggi con tariffa applicata da verificare'].filter(Boolean);
    return `<p class="${perche ? 'err' : 'note'}" id="ci-stato">${u}${perche ? ' · ' + perche + ': dati da verificare' : ''}${parti.length ? ' · ' + parti.join(' · ') : ''}</p>`;
  }
  return {
    compensoDi, scelta, stato,
    /** Sedi e nomi proponibili; un cliente con sole sedi non attive non torna nemmeno dai viaggi passati. */
    attive: () => S.locations.filter(sedeAttiva),
    nomi() { const k = s => unito(s), si = S.locations.filter(l => l.cliente && sedeAttiva(l)).map(l => l.cliente), at = new Set(si.map(k)), no = new Set(S.locations.filter(l => l.cliente && !sedeAttiva(l)).map(l => k(l.cliente)).filter(x => !at.has(x))); return [...new Set([...S.trips.map(t => t.cliente), ...si])].filter(c => c && !no.has(k(c))); },
    /** Viaggio non ancora iniziato su una sede rimossa e non confermata come equivalente: conservato, non assegnabile. */
    fermo: t => !t.esec && S.locations.some(l => l.rimossa && [t.ritiro, t.destinazione, t.riconsegna].includes(l.id) && scheda(l).stato !== 'confermata'),
    autoValue: t => { const c = diViaggio(t); return c.stato === 'valida' ? c.euro : null; },
    /** Compila il compenso ricordando quale revisione è stata applicata (impronta, non importo). */
    applica(t) { const c = diViaggio(t); delete t.vlts; delete t.tfirma; t.valore = null; if (c.stato === 'valida') { t.valore = c.euro; t.vlts = true; if (c.firma) t.tfirma = c.firma; } },
    blockers: s => { const b = blocchi(s), n = inaffidabili(s.trips, t => diViaggio(t).stato).length; return n ? [...b, n + ' viaggi con tariffa LTS in conflitto, mancante o non aggiornata: sincronizza LTS o correggi il compenso.'] : b; },
    carta() {
      const loc = S.locations.find(l => l.id === scelta()); if (loc?.tipo !== 'cliente') return '';
      const ass = scheda(loc), L = S.live;
      return carta({ loc, ass, comp: compenso(loc, L, ass.riga), tmp: tempi(X.MEM, loc.id), mat: maturato(S.trips, loc.id), cat: L?.catalogo, verificato: ass.riga ? L.catalogoAl : L?.verificato, statoSync: stato(), eur, nome, esc, chip6 });
    },
    lega() {
      const decidi = async (id, si) => { const c = conferme(), s = scelta(); await X.MEM.setCatalog('config', 'cid', { id: 'ci65', sedi: { ...c, [s]: si ? { uguale: id } : { diverse: [...(c[s]?.diverse ?? []), id] } } }, 'reale'); render(); };
      document.querySelectorAll('[data-ci-si],[data-ci-no]').forEach(b => { b.onclick = () => decidi(b.dataset.ciSi ?? b.dataset.ciNo, b.dataset.ciSi !== undefined); });
    },
  };
}
