/** V6.7 Logistic Memory (Fase A): memoria statistica dei viaggi registrati in LTS, solo in sessione.
 *  Fonte: archivi autorizzati già letti dalla sincronizzazione. Nessuna rete, nessuna persistenza, nessun tempo o percorso dedotto. */
const KEYS = ['facchinaggioBilico', 'facchinaggioReefer', 'reefer', 'adr', 'pernotto', 'sabatoPorto', 'sabatoTrasferta', 'preOrario'];
const SAT = 'sabatoTrasferta', DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const OBIETTIVO = { giorno: 3500, mese: 98000 };
const norm = v => String(v ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
const cents = v => v === null || v === undefined ? null : Number.isSafeInteger(v) && v >= 0 ? v : NaN;
const bump = (m, k, d) => { const v = (m.get(k) ?? 0) + d; if (v) m.set(k, v); else m.delete(k); };

/** Multipresa V2: i campi legacy restano invariati; un elenco aggiuntivo non valido blocca l'intero archivio. */
const extraPrese = t => t?.extraPickups ?? [];
function multipresaValida(t) {
  if (!t || !Object.hasOwn(t, 'extraPickups')) return true;
  const a = t.extraPickups; if (!Array.isArray(a) || a.length > 18) return false;
  if (a.length && (!norm(t.secondClient) || !norm(t.secondCity) || (Object.hasOwn(t, 'sumPickupFares') && typeof t.sumPickupFares !== 'boolean'))) return false;
  const ids = new Set();
  for (const p of a) {
    if (!p || typeof p !== 'object' || Array.isArray(p) || typeof p.id !== 'string' || !p.id.trim() || p.id.trim().length > 128 || ids.has(p.id.trim()) ||
      typeof p.client !== 'string' || !norm(p.client) || norm(p.client).length > 500 || typeof p.city !== 'string' || !norm(p.city) || norm(p.city).length > 500 ||
      Number.isNaN(cents(p.fareCents)) || (p.fareCents != null && p.fareCents > 99999999)) return false;
    ids.add(p.id.trim());
  }
  return true;
}
/** Importi come il Registro (calculateTripAmounts): snapshot registrati, null ≠ 0, SABATO TRASFERTA una volta per autista e giorno. */
function importo(t, conSabato) {
  const second = !!t.secondCity && t.sumPickupFares !== false;
  const parti = [t.fareCents, ...(second ? [t.secondFareCents, ...extraPrese(t).map(p => p.fareCents)] : []), ...t.services.filter(s => s !== SAT || conSabato).map(s => t.extraCents?.[s])];
  return { tot: parti.reduce((a, c) => a + (c ?? 0), 0), manca: parti.some(c => c == null), noto: parti.some(c => c != null) };
}
function valido(t) {
  if (!t || typeof t.id !== 'string' || !t.id || t.id.length > 200 || !DAY.test(t.date ?? '') || new Date(Date.parse(t.date + 'T00:00:00Z') || 0).toISOString().slice(0, 10) !== t.date || !norm(t.client) || !norm(t.city)) return false;
  if (!Array.isArray(t.services ?? []) || (t.services ?? []).some(s => !KEYS.includes(s))) return false;
  if ([t.fareCents, t.secondFareCents].some(v => Number.isNaN(cents(v)))) return false;
  return (t.services ?? []).every(s => !Number.isNaN(cents(t.extraCents?.[s])));
}
/** Proiezione minima: data, cliente/località (e seconda presa), servizi, importo registrato. Esclusi note, container, telefono, timestamp. */
function proietta(trips) {
  const ok = [], visti = new Set(); let scartati = 0;
  for (const t of trips) { if (!valido(t) || visti.has(t.id)) { scartati++; continue; } visti.add(t.id); ok.push({ ...t, services: [...new Set(t.services ?? [])] }); }
  const owner = new Map(), known = t => t.extraCents?.[SAT] != null;
  for (const t of ok) if (t.services.includes(SAT)) {
    const o = owner.get(t.date);
    if (!o || (known(t) !== known(o) ? known(t) : String(t.createdAt ?? '') !== String(o.createdAt ?? '') ? String(t.createdAt ?? '') < String(o.createdAt ?? '') : t.id < o.id)) owner.set(t.date, t);
  }
  return { scartati, eventi: ok.map(t => {
    const { tot, manca, noto } = importo(t, !t.services.includes(SAT) || owner.get(t.date) === t);
    const p = { id: t.id, d: t.date, c: norm(t.client), l: norm(t.city), c2: t.secondCity ? norm(t.secondClient) : '', l2: t.secondCity ? norm(t.secondCity) : '', s: t.services.slice().sort(), tot, manca, noto, ...(extraPrese(t).length ? { more: extraPrese(t).map(x => [norm(x.client), norm(x.city)]) } : {}) };
    return [p, JSON.stringify(p)];
  }) };
}
const impronta = fps => { let h = 2166136261; for (const f of fps.sort()) for (let i = 0; i < f.length; i++) h = Math.imul(h ^ f.charCodeAt(i), 16777619); return fps.length + ':' + (h >>> 0).toString(36); };
const NON_COMPLETO = new Set(['incompleto', 'revisione precedente', 'revisione incoerente', 'riduzione anomala']);
const settimana = d => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 3 - (t.getUTCDay() + 6) % 7); const y = t.getUTCFullYear(); return y + '-W' + String(1 + Math.floor((t - Date.UTC(y, 0, 1)) / 6048e5)).padStart(2, '0'); };

export function createLogisticMemory({ now = () => Date.now() } = {}) {
  let ev, drv, A, tot;
  const reset = () => {
    ev = new Map(); drv = new Map(); tot = { nuovi: 0, aggiornati: 0, revocati: 0, ignorati: 0, ultimo: null, ultimoCompleto: null };
    A = { giorno: new Map(), mese: new Map(), sett: new Map(), wd: new Map(), sede: new Map(), loc: new Map(), coppia: new Map(), servizi: new Map(), dd: new Map(), mm: new Map(), ddCent: new Map(), mmCent: new Map(), ddManca: new Map(), mmManca: new Map(), cent: 0, mancanti: 0, senzaImporto: 0 };
  };
  reset();
  function contributo(drvId, p, k) {
    const dd = drvId + '|' + p.d, mm = drvId + '|' + p.d.slice(0, 7);
    bump(A.giorno, p.d, k); bump(A.mese, p.d.slice(0, 7), k); bump(A.sett, settimana(p.d), k); bump(A.wd, new Date(p.d + 'T00:00:00Z').getUTCDay(), k);
    const prese = [[p.c, p.l], ...(p.l2 ? [[p.c2, p.l2]] : []), ...(p.more ?? [])];
    for (const [c, l] of prese) { bump(A.sede, c + ' — ' + l, k); bump(A.loc, l, k); }
    if (prese.length > 1) bump(A.coppia, prese.map(([c,l]) => c + ' — ' + l).join(' → '), k);
    for (const s of p.s) bump(A.servizi, s, k);
    bump(A.dd, dd, k); bump(A.mm, mm, k); bump(A.ddCent, dd, k * p.tot); bump(A.mmCent, mm, k * p.tot);
    A.cent += k * p.tot; if (p.manca) { A.mancanti += k; bump(A.ddManca, dd, k); bump(A.mmManca, mm, k); } if (!p.noto) A.senzaImporto += k;
  }
  return {
    /** Archivio di un autista. `letto`: identificativo univoco della lettura server (assente = copia non verificata).
     *  Revisioni precedenti o incoerenti ignorate; revoche solo da elenco viaggi completo. */
    ingest(drvId, archive, on = true) {
      const rev = Number.isSafeInteger(archive?.revision) ? archive.revision : null, letto = archive?.letto ?? null, trips = archive?.state?.trips, prev = drv.get(drvId);
      const out = { nuovi: 0, aggiornati: 0, revocati: 0, scartati: 0, esito: 'applicato' }, no = e => { out.esito = e; tot.ignorati++; return out; };
      if (prev) prev.on = on;
      if (!Array.isArray(trips) || trips.some(t => !multipresaValida(t))) return no('incompleto');
      if (prev && prev.rev !== null && (rev === null || rev < prev.rev)) return no(rev === null ? 'revisione incoerente' : 'revisione precedente');
      if (prev && rev === prev.rev && (letto === null || letto === prev.letto)) { out.esito = 'invariato'; return out; }
      const { scartati, eventi } = proietta(trips), chiavi = new Set(), imp = impronta(eventi.map(e => e[1]));
      if (prev && rev !== null && rev === prev.rev) { if (imp !== prev.imp) return no('revisione incoerente'); prev.letto = letto; out.esito = 'invariato'; return out; }
      // Archivio più che dimezzato: si applica solo se la stessa revisione torna da una NUOVA lettura server (mai da copia riusata).
      if (prev && prev.keys.size >= 10 && eventi.length < prev.keys.size * 0.5 && !(rev !== null && letto !== null && prev.pend?.rev === rev && prev.pend.letto !== letto)) {
        if (!prev.pend || prev.pend.rev !== rev) prev.pend = { rev, letto }; return no('riduzione anomala');
      }
      for (const [p, fp] of eventi) {
        const k = drvId + '\u0000' + p.id, old = ev.get(k); chiavi.add(k);
        if (old?.fp === fp) continue;
        if (old) { contributo(drvId, old.p, -1); out.aggiornati++; } else out.nuovi++;
        ev.set(k, { p, fp }); contributo(drvId, p, 1);
      }
      for (const k of prev?.keys ?? []) if (!chiavi.has(k)) { contributo(drvId, ev.get(k).p, -1); ev.delete(k); out.revocati++; }
      drv.set(drvId, { rev, letto, imp, keys: chiavi, scartati, on, pend: null });
      out.scartati = scartati; tot.nuovi += out.nuovi; tot.aggiornati += out.aggiornati; tot.revocati += out.revocati; tot.ultimo = now();
      return out;
    },
    /** Esito di una sincronizzazione: archivi (Map id → {state, rev, letto, on}); `elenco` = elenco autorevole degli archivi autorizzati.
     *  Con elenco completo gli archivi non più autorizzati sono revocati; quelli autorizzati ma non letti restano.
     *  L'ultimo aggiornamento completo avanza solo con letture tutte riuscite e coerenti. */
    sync(arch, { completa = false, elenco = null } = {}) {
      const r = { nuovi: 0, aggiornati: 0, revocati: 0, scartati: 0, autistiRimossi: 0, problemi: 0 };
      for (const [id, a] of arch ?? []) { const x = this.ingest(id, { revision: a.rev, state: a.state, letto: a.letto }, a.on !== false); for (const k in x) if (k in r) r[k] += x[k]; if (NON_COMPLETO.has(x.esito)) r.problemi++; }
      if (elenco?.completo) for (const [id, d] of drv) if (!elenco.ids.has(id)) {
        for (const k of d.keys) { contributo(id, ev.get(k).p, -1); ev.delete(k); r.revocati++; tot.revocati++; }
        drv.delete(id); r.autistiRimossi++; tot.ultimo = now();
      }
      if (completa && elenco?.completo && !r.problemi && [...drv.values()].every(d => !d.pend)) tot.ultimoCompleto = now();
      return r;
    },
    /** Archivi con riduzione sospetta in attesa di una nuova lettura server. */
    rileggi: () => new Set([...drv].filter(([, d]) => d.pend).map(([id]) => id)),
    wipe: reset,
    get size() { return ev.size; },
    summary(top = 5) {
      const giorni = [...A.giorno.keys()].sort(), dd = [...A.dd.keys()].map(k => A.ddCent.get(k) ?? 0), mm = [...A.mm.keys()].map(k => A.mmCent.get(k) ?? 0), scartati = [...drv.values()].reduce((s, d) => s + d.scartati, 0);
      const clienti = new Set([...A.sede.keys()].map(k => k.slice(0, k.lastIndexOf(' — ')))), sorted = m => [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'it')).slice(0, top);
      const nulla = ev.size > 0 && A.senzaImporto === ev.size, inatt = [...drv.values()].filter(d => !d.on && d.keys.size);
      return { viaggi: ev.size, scartati, autisti: [...drv.values()].filter(d => d.on && d.keys.size).length, autistiInattivi: inatt.length, viaggiInattivi: inatt.reduce((s, d) => s + d.keys.size, 0), dal: giorni[0] ?? null, al: giorni.at(-1) ?? null, giorniConDati: giorni.length,
        autistaGiorni: A.dd.size, clienti: clienti.size, localita: A.loc.size, importoRegistrato: nulla ? null : A.cent, importiMancanti: A.mancanti, senzaImporto: A.senzaImporto,
        mediaGiornoAutista: dd.length && !nulla ? Math.round(A.cent / dd.length) : null, giornateIncomplete: A.ddManca.size, mesiIncompleti: A.mmManca.size, giorniObiettivo: dd.filter(c => c >= OBIETTIVO.giorno).length,
        mesiObiettivo: mm.filter(c => c >= OBIETTIVO.mese).length, autistaMesi: mm.length, inAttesa: [...drv.values()].filter(d => d.pend).length, sedi: sorted(A.sede), coppie: sorted(A.coppia), servizi: sorted(A.servizi, 8),
        perGiornoSettimana: [1, 2, 3, 4, 5, 6, 0].map(g => A.wd.get(g) ?? 0), mesi: [...A.mese].sort(), minutiDedotti: 0, ...tot };
    },
  };
}
const eur = c => c == null ? 'n/d' : (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
/** Riquadro «Memoria logistica»: solo aggregati, nessun numero dimostrativo, testo sempre escapato. */
export function memoriaHtml(m, esc, reali = 0) {
  const r = (k, v) => `<tr><td>${esc(k)}</td><td>${esc(String(v))}</td></tr>`, ora = t => t ? new Date(t).toLocaleString('it-IT') : 'mai';
  if (!m.viaggi && !m.ultimo) return `<section class="card" id="mem67"><h2>Memoria logistica</h2><p class="note">In attesa della prima lettura completa degli archivi LTS autorizzati.</p></section>`;
  return `<section class="card" id="mem67"><h2>Memoria logistica</h2><p class="note">Apprendimento attivo solo durante la sessione autorizzata: si azzera all’uscita e si ricostruisce dagli archivi LTS al nuovo accesso. Nessun apprendimento a pagina chiusa.</p>
  <div class="tw"><table><tbody>${r('Ultimo aggiornamento completo', ora(m.ultimoCompleto))}${r('Periodo', m.dal ? m.dal + ' → ' + m.al : 'n/d')}${r('Viaggi unici validi / scartati', m.viaggi + ' / ' + m.scartati)}${r('Autisti · clienti · località', m.autisti + ' · ' + m.clienti + ' · ' + m.localita)}${m.autistiInattivi ? r('Autisti non attivi (solo storico)', m.autistiInattivi + ' · ' + m.viaggiInattivi + ' viaggi') : ''}${m.inAttesa ? r('Riduzioni sospette', m.inAttesa + ' archivi in attesa di nuova lettura verificata') : ''}${r('Nuovi · aggiornati · revocati', m.nuovi + ' · ' + m.aggiornati + ' · ' + m.revocati)}${r('Giorni con dati · giornate autista', m.giorniConDati + ' · ' + m.autistaGiorni)}${r('Importo registrato (snapshot)', eur(m.importoRegistrato) + (m.importiMancanti ? ' · ' + m.importiMancanti + ' viaggi con importo mancante' : ''))}${r('Media per giornata autista (obiettivo 35 €)', eur(m.mediaGiornoAutista) + ' su ' + m.autistaGiorni + ' giornate · ' + m.giorniObiettivo + ' a obiettivo' + (m.giornateIncomplete ? ' · somma incompleta in ' + m.giornateIncomplete : ''))}${r('Mesi autista a 980 €', m.mesiObiettivo + ' su ' + m.autistaMesi + (m.mesiIncompleti ? ' · somma incompleta in ' + m.mesiIncompleti : ''))}${r('Sedi più frequenti', m.sedi.map(([k, n]) => k + ' (' + n + ')').join('; ') || 'n/d')}${r('Prese abbinate registrate', m.coppie.map(([k, n]) => k + ' (' + n + ')').join('; ') || 'nessuna')}${r('Tempi e percorsi', 'non dedotti dal Registro · ' + reali + ' misure reali operative')}</tbody></table></div></section>`;
}
