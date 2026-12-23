/** Backend SIMULATO in memoria per l'anteprima locale: stessi contratti delle Edge Functions del Registro (vedi inventario.json), dati sintetici, nessuna rete.
 * Le correzioni usano le funzioni reali `applyAdminRecordEdit` e `domain.mjs` del commit fissato. */
import { randomBytes, randomUUID } from 'node:crypto';
import { ADMIN, ADMIN2, AUTISTI, archivi, letture, maps, posizionamenti, richieste, tariffe } from './dati.mjs';
import { esegui } from '../posizionamenti.mjs';
import { daArchivi, pubblica, riserva } from '../controllo-container.mjs';

const EXTRA = ['facchinaggioBilico', 'facchinaggioReefer', 'reefer', 'adr', 'pernotto', 'sabatoPorto', 'sabatoTrasferta', 'preOrario'];
const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
const no = (status, error) => { throw Object.assign(new Error(error), { status }); };
const centOk = v => Number.isSafeInteger(v) && v >= 0 && v <= 99999999;
const MAI = Symbol('risposta persa');

export function creaBackend({ domain, applyAdminRecordEdit, validatePayrollPdf = () => ({ ok: true }), ora = () => Date.now(), mfaIscritta = true }) {
  const { validateState, emptyState, emptyExtraRates, tripAmounts, buildTripAmountContext, normalizeText } = domain;
  const iso = () => new Date(ora()).toISOString(), oggi = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(ora());
  const chiave = (a, b) => normalizeText(a) + '|' + normalizeText(b);
  const arch = new Map([...archivi(oggi)].map(([id, a]) => [id, { revision: a.revision, updatedAt: new Date(ora() - a.giorni * 864e5).toISOString(), audit: [], state: validateState({ ...emptyState(), ...a.stato, trips: a.stato.trips.map(t => ({ ...t, extraCents: { ...emptyExtraRates(), ...t.extraCents } })) }) }]));
  const db = {
    arch, autisti: AUTISTI.map(d => ({ ...d, expiresAt: d.status === 'invited' ? new Date(ora() + 864e5).toISOString() : null })), rimossi: [],
    maps: maps(), tariffe: tariffe().map(t => ({ ...t, updatedAt: iso() })), extra: EXTRA.map(serviceKey => ({ serviceKey, cents: serviceKey === 'preOrario' ? 0 : serviceKey === 'pernotto' ? 4000 : null, revision: 1 })),
    richieste: richieste().map(r => ({ ...r, submittedAt: iso() })), documenti: [], sessioni: new Map(), mfa: mfaIscritta, fattori: mfaIscritta ? [{ id: ADMIN.fattore, label: 'LTS anteprima' }] : [], ultimaMail: null
  };
  /** Guasti iniettabili dai collaudi: { funzione: status | 'persa' }. */
  const guasti = new Map(), registro = [];

  // ——— Sessione e MFA ———
  const emetti = (sid, aal, id) => {
    const s = db.sessioni.get(sid) ?? { attiva: true, id }; s.aal = aal; s.refresh = randomBytes(24).toString('base64url'); db.sessioni.set(sid, s);
    const exp = 3600; s.scade = ora() + exp * 1000;
    return { user_id: s.id, role: 'admin', access_token: `${b64({ alg: 'none' })}.${b64({ sub: s.id, session_id: sid, aal })}.${randomBytes(12).toString('base64url')}`, refresh_token: s.refresh, expires_in: exp, mfa_verified: aal === 'aal2' };
  };
  const sessione = h => {
    const t = /^Bearer ([A-Za-z0-9._-]{50,4096})$/.exec(h.authorization || '')?.[1]; if (!t) no(401, 'Accedi nuovamente.');
    let c; try { c = JSON.parse(Buffer.from(t.split('.')[1], 'base64url')); } catch { no(401, 'Accedi nuovamente.'); }
    const s = db.sessioni.get(c.session_id); if (!s || c.sub !== s.id) no(401, 'Accedi nuovamente.');
    if (!s.attiva) no(403, 'Sessione revocata.'); if (s.scade < ora()) no(401, 'Sessione scaduta.');
    return { sid: c.session_id, s, aal: c.aal };
  };
  /** Ogni endpoint amministrativo richiede sessione viva e MFA iscritta e verificata (428). */
  const admin = h => { const x = sessione(h); if (!db.mfa || x.aal !== 'aal2') no(428, 'Conferma MFA richiesta.'); return x; };
  const accesso = (q, h) => {
    if (q.action === 'login') { const tel = String(q.phone).replace(/\D/g, '').replace(/^39(?=3\d{9}$)/, ''), u = [ADMIN, ADMIN2].find(a => a.phone === tel && a.password === q.password) ?? no(401, 'Numero o password non corretti.'); return emetti(randomUUID(), 'aal1', u.id); }
    if (q.action === 'refresh') { const [sid, s] = [...db.sessioni].find(([, x]) => x.refresh === q.refresh_token) ?? []; if (!s) no(401, 'Sessione scaduta.'); if (!s.attiva) no(403, 'Sessione revocata.'); return emetti(sid, s.aal); }
    const x = sessione(h);
    if (q.action === 'session') return { active: true, user_id: x.s.id, role: 'admin', mfa_enrolled: db.mfa, mfa_verified: x.aal === 'aal2' };
    if (q.action === 'logout') { x.s.attiva = false; return { revoked: true, authRefreshRevoked: true }; }
    if (q.action === 'mfa-factors') return { factors: db.fattori };
    if (q.action === 'mfa-enroll' || q.action === 'mfa-enroll-backup') {
      const riserva = q.action === 'mfa-enroll-backup'; if (riserva) admin(h); else if (db.mfa) no(409, 'Authenticator già configurato.');
      x.s.pendente = { id: randomUUID(), label: riserva ? 'LTS riserva' : 'LTS anteprima' };
      return { factor_id: x.s.pendente.id, secret: 'ANTEPRIMASENZASEGRETO', qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="white"/><text x="20" y="100">QR SIMULATO</text></svg>', ...(riserva ? { purpose: 'backup' } : {}) };
    }
    if (q.action === 'mfa-verify') {
      if (q.code !== ADMIN.codice) no(401, 'Codice non valido o scaduto.'); const p = x.s.pendente;
      if (p && (!q.factor_id || q.factor_id === p.id)) { db.fattori.push(p); db.mfa = true; x.s.pendente = null; } else if (!db.mfa) no(409, 'Configura prima Authenticator.');
      return emetti(x.sid, 'aal2');
    }
    no(400, 'Operazione non disponibile.');
  };

  // ——— Autisti ———
  const codice = d => ({ ok: true, phone: d.phone, firstName: d.firstName, lastName: d.lastName, code: randomBytes(32).toString('base64url'), expiresAt: new Date(ora() + 864e5).toISOString() });
  const tel = v => { let n = String(v ?? '').replace(/[\s().-]+/g, ''); if (/^3\d{9}$/.test(n)) n = '+39' + n; return /^\+[1-9]\d{7,14}$/.test(n) ? n : no(400, 'Numero di telefono non valido.'); };
  const autisti = q => {
    if (q.action === 'list') return { drivers: db.autisti.map(({ id, ...d }) => d) };
    const phone = tel(q.phone), i = db.autisti.findIndex(d => d.phone === phone), d = db.autisti[i], inAttesa = d && ['pending', 'invited', 'revoked', 'expired'].includes(d.status);
    switch (q.action) {
      case 'issue': {
        const firstName = String(q.firstName ?? '').trim(), lastName = String(q.lastName ?? '').trim(); if (!firstName || !lastName) no(400, 'Nome, cognome o numero di telefono non validi.');
        if (d && !inAttesa) no(409, 'Questo numero è già associato a un account. Usa Gestisci accessi.'); if (db.rimossi.some(r => r.phone === phone)) no(409, 'Numero già associato a un account rimosso: usa Reinserisci account rimosso, senza generare un nuovo utente.');
        const n = d ?? { id: null, phone }; Object.assign(n, { firstName, lastName, status: 'invited' }); if (!d) db.autisti.push(n); const c = codice(n); n.expiresAt = c.expiresAt; return c;
      }
      case 'set-access': if (typeof q.enabled !== 'boolean') no(400, 'Stato accesso non valido.'); if (!d?.id) no(404, 'Autista non trovato. L’account amministratore non può essere modificato.'); if (d.status === 'resetting') no(409, 'Completa o annulla il ripristino credenziali prima di riattivare il login.'); d.status = q.enabled ? 'active' : 'disabled'; return { ok: true, enabled: q.enabled };
      case 'issue-reset': if (!d?.id) no(404, 'Account autista non trovato. Usa Genera invito per un nuovo autista.'); d.status = 'resetting'; return { ...codice(d), mode: 'reset' };
      case 'revoke-reset': if (d?.status !== 'resetting') no(409, 'Nessun ripristino ancora annullabile. Aggiorna l’elenco autisti.'); d.status = 'disabled'; return { ok: true, revoked: 1 };
      case 'revoke-invite': if (d?.status !== 'invited') no(409, 'Invito già utilizzato o annullato. Aggiorna l’elenco autisti.'); d.status = 'revoked'; d.expiresAt = null; return { ok: true, revoked: 1 };
      case 'remove-pending': if (!inAttesa) no(409, 'Autista non trovato o attivazione già completata. Aggiorna l’elenco.'); db.autisti.splice(i, 1); return { ok: true, removed: true };
      case 'remove-activated': if (!d?.id) no(409, 'Autista attivo non trovato o già rimosso. Aggiorna l’elenco.'); db.rimossi.push(...db.autisti.splice(i, 1)); return { ok: true, removed: true };
      case 'reinsert-activated': { const r = db.rimossi.findIndex(x => x.phone === phone); if (r < 0) no(409, 'Nessun account rimosso per questo numero oppure ripristino credenziali in corso.'); db.autisti.push({ ...db.rimossi.splice(r, 1)[0], status: 'active' }); return { ok: true, restored: true, phone, message: 'Autista reinserito: lo stesso account e i suoi viaggi sono conservati.' }; }
      case 'revoke-sessions': if (!d?.id) no(404, 'Autista attivato non trovato.'); return { ok: true, revoked: true, message: 'Dispositivi scollegati: servono nuove credenziali di accesso. Viaggi conservati.' };
    }
    no(400, 'Operazione non disponibile.');
  };

  // ——— Archivi e correzioni ———
  const nome = d => [d.firstName, d.lastName].filter(Boolean).join(' ');
  const attivati = () => [...db.autisti, ...db.rimossi].filter(d => d.id);
  const redatto = s => ({ ...s, trips: s.trips.map(t => ({ ...t, note: '' })) }), traccia = a => a.audit.slice(0, 40).map(({ prima, ...x }) => x);
  const archivio = q => {
    if (q.action === 'list') return { drivers: attivati().map(d => { const a = arch.get(d.id); return { id: d.id, phone: d.phone, name: nome(d), status: db.rimossi.includes(d) ? 'removed' : d.status === 'active' ? 'active' : 'disabled', revision: a?.revision ?? null, updatedAt: a?.updatedAt ?? null, counts: a ? { trips: a.state.trips.length, customers: a.state.customers.length, legacyTariffs: a.state.tariffs.length } : null }; }) };
    const a = arch.get(q.driverId); if (!attivati().some(d => d.id === q.driverId)) no(404, 'Autista non trovato.');
    if (q.action === 'read') return { archive: a ? { revision: a.revision, updatedAt: a.updatedAt, state: redatto(a.state) } : null, audit: a ? traccia(a) : [] };
    if (q.action !== 'mutate') no(400, 'Richiesta non valida.');
    if (!a) no(409, 'L’archivio non è ancora stato sincronizzato dall’autista.'); if (q.expectedRevision !== a.revision) no(409, 'L’archivio è cambiato. Aggiorna prima di salvare.');
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(q.requestId || '')) no(400, 'Richiesta non valida.');
    const reason = String(q.reason ?? '').trim(); if (reason.length > 500 || (q.operation === 'delete' && reason.length < 8)) no(400, 'Per eliminare un elemento inserisci una motivazione di almeno 8 caratteri.');
    let restoreRecord = null; if (q.operation === 'restore') { const e = a.audit.find(x => x.id === q.auditId); if (!e || e.action !== 'delete' || e.category !== q.category || e.recordId !== q.recordId) no(409, 'Archivio modificato: aggiorna prima di salvare.'); restoreRecord = e.prima; }
    let r; try { r = applyAdminRecordEdit(a.state, { action: q.operation, category: q.category, id: q.recordId, patch: q.patch || {}, restoreRecord, updateLinkedTrips: q.updateLinkedTrips === true }, iso()); } catch (e) { no(400, e.message); }
    a.audit.unshift({ id: randomUUID(), at: iso(), category: q.category, action: q.operation, recordId: q.recordId, reason: [reason, q.updateLinkedTrips && r.affectedTrips ? `Modificati ${r.affectedTrips} viaggi collegati` : '', r.preservedLegacyTariffs ? `${r.preservedLegacyTariffs} tariffe storiche conservate separate` : ''].filter(Boolean).join(' · '), beforeRevision: a.revision, afterRevision: a.revision + 1, prima: r.before ?? null });
    a.state = r.state; a.revision++; a.updatedAt = iso();
    return { revision: a.revision, state: redatto(a.state), affectedTrips: r.affectedTrips || 0, preservedLegacyTariffs: r.preservedLegacyTariffs || 0, audit: traccia(a) };
  };

  // ——— Report e analisi (mai la nota privata) ———
  const righe = () => attivati().flatMap(d => { const a = arch.get(d.id); if (!a) return []; const ctx = buildTripAmountContext(a.state.trips); return a.state.trips.map(t => { const m = tripAmounts(t, ctx); return { id: t.id, driverId: d.id, driverName: nome(d), date: t.date, client: t.client, city: t.city, container: t.container, secondClient: t.secondClient, secondCity: t.secondCity, services: t.services, adminNote: t.adminNote, amountCents: m.totalCents, totalCents: m.totalCents, missingTariff: m.missingTariff, updatedAt: t.updatedAt }; }); }).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const somma = L => ({ trips: L.length, days: new Set(L.map(x => x.driverId + x.date)).size, drivers: new Set(L.map(x => x.driverId)).size, totalCents: L.reduce((n, x) => n + x.amountCents, 0), missingTariffCount: L.filter(x => x.missingTariff).length });
  const avvisi = L => {
    const out = [], visti = new Map(), riga = (type, severity, x, detail) => ({ type, severity, driverId: x.driverId, driverName: x.driverName, tripId: x.id, date: x.date, detail });
    for (const x of L) { if (x.missingTariff) out.push(riga('tariff', 'warning', x, 'Tariffa incompleta: ' + x.container)); const k = x.date + '|' + x.container; if (visti.has(k)) out.push(riga('duplicate', 'warning', x, 'Container ripetuto nella stessa data: ' + x.container)); else visti.set(k, x); }
    for (const d of attivati()) { const a = arch.get(d.id), g = a ? Math.floor((ora() - Date.parse(a.updatedAt)) / 864e5) : null; if (a && g >= 7) out.push({ type: 'sync', severity: 'info', driverId: d.id, driverName: nome(d), detail: 'Archivio non aggiornato', days: g }); }
    return out;
  };
  const report = q => {
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(q.month || '')) no(400, 'Filtri report non validi.');
    const tutte = righe(), autista = q.driverId ? tutte.filter(x => x.driverId === q.driverId) : tutte, mese = m => autista.filter(x => x.date.startsWith(m));
    if (q.action === 'overview') {
      const L = mese(q.month), S = somma(L), off = q.offset || 0, lim = Math.min(40, q.limit || 40);
      return { month: q.month, driverId: q.driverId || null, summary: { trips: S.trips, days: S.days, drivers: S.drivers, knownTotalCents: S.totalCents, missingTariffCount: S.missingTariffCount }, drivers: attivati().map(d => { const x = somma(tutte.filter(r => r.driverId === d.id && r.date.startsWith(q.month))); return { id: d.id, name: nome(d), active: d.status === 'active', trips: x.trips, days: x.days, totalCents: x.totalCents, missingTariffCount: x.missingTariffCount }; }),
        chart: [...new Set(L.map(x => x.date))].sort().map(date => ({ date, count: L.filter(x => x.date === date).length, totalCents: somma(L.filter(x => x.date === date)).totalCents })), trips: L.slice(off, off + lim), pagination: { total: L.length, offset: off, limit: lim }, incompleteArchives: 0, reportedAt: iso(), source: 'synced-account-archives' };
    }
    if (q.action !== 'insights') no(400, 'Operazione non disponibile.');
    const da = q.fromDate || q.month + '-01', a = q.toDate || new Date(Date.UTC(+q.month.slice(0, 4), +q.month.slice(5), 0)).toISOString().slice(0, 10), indietro = n => new Date(Date.UTC(+q.month.slice(0, 4), +q.month.slice(5) - 1 - n, 1)).toISOString().slice(0, 7);
    if (da > a) no(400, 'Controlla le date del periodo.');
    const L = autista.filter(x => x.date >= da && x.date <= a && (!q.client || x.client === q.client) && (!q.city || x.city === q.city) && (!q.container || x.container.includes(normalizeText(q.container))));
    const classifica = k => [...new Set(L.map(x => x[k]))].map(name => ({ name, count: L.filter(x => x[k] === name).length, totalCents: somma(L.filter(x => x[k] === name)).totalCents })).sort((x, y) => y.count - x.count), mesi = righeA => Array.from({ length: 12 }, (_, i) => ({ month: indietro(11 - i), ...somma(righeA.filter(x => x.date.startsWith(indietro(11 - i)))) }));
    const A = avvisi(L).filter(x => !q.driverId || x.driverId === q.driverId), S = somma(L);
    return { month: q.month, range: { fromDate: da, toDate: a }, selection: { driverId: q.driverId || '', client: q.client || '', city: q.city || '', container: q.container || '' }, summary: S, records: L, daily: [...new Set(L.map(x => x.date))].sort().map(date => { const s = somma(L.filter(x => x.date === date)); return { date, count: s.trips, trips: s.trips, totalCents: s.totalCents }; }),
      monthly: mesi(autista), compareMonthly: q.compareDriverId ? mesi(tutte.filter(x => x.driverId === q.compareDriverId)) : [], drivers: [q.driverId, q.compareDriverId].filter(Boolean).map(id => ({ id, name: nome(attivati().find(d => d.id === id) ?? {}), ...somma(tutte.filter(x => x.driverId === id && x.date.startsWith(q.month))) })),
      currentMonth: { month: q.month, ...somma(mese(q.month)) }, previousMonth: { month: indietro(1), ...somma(mese(indietro(1))) }, clients: classifica('client'), routes: classifica('city'), options: { clients: [...new Set(autista.map(x => x.client))].sort(), cities: [...new Set(autista.map(x => x.city))].sort() }, alerts: A.slice(0, 100), alertTotal: A.length, incompleteArchives: 0, partial: S.missingTariffCount > 0, reportedAt: iso() };
  };

  // ——— Tariffe, clienti condivisi, Google Maps ———
  const tariffa = q => {
    if (q.action === 'list') return { tariffs: db.tariffe, extraRates: db.extra };
    if (q.action === 'extra-save') { const e = db.extra.find(x => x.serviceKey === q.serviceKey); if (!e || q.serviceKey === 'reefer' || !(q.cents === null || centOk(q.cents))) no(422, 'Servizio extra o importo non valido.'); if (q.expectedRevision !== e.revision) no(409, 'Tariffa extra modificata da un altro amministratore. Aggiorna elenco.'); e.cents = q.cents; e.revision++; e.updatedAt = iso(); return { extra: e }; }
    if (!centOk(q.cents)) no(422, 'Importo non valido.'); const client = normalizeText(q.client), city = normalizeText(q.city); if (client.length < 2 || !city) no(422, 'Cliente non valido.');
    const t = db.tariffe.find(x => x.client === client && x.city === city);
    if (q.id !== undefined) { if (!t || t.id !== q.id || t.revision !== q.expectedRevision) no(409, 'La tariffa è stata modificata da un altro amministratore. Aggiorna la pagina.'); Object.assign(t, { cents: q.cents, revision: t.revision + 1, updatedAt: iso() }); return { tariff: t }; }
    if (t) no(409, 'Esiste già una tariffa per questo cliente e località.'); return { tariff: aggiungi(client, city, q.cents) };
  };
  const aggiungi = (client, city, cents) => { const t = { id: randomUUID(), client, city, cents, revision: 1, updatedAt: iso() }; db.tariffe.push(t); return t; };
  const cliente = q => {
    const c = { name: normalizeText(q.name), city: normalizeText(q.city), address: normalizeText(q.address), mapsUrl: q.url || '', source: q.url ? 'google_maps_link' : 'manual', operationalNotes: normalizeText(q.notes) };
    if (c.name.length < 2 || c.city.length < 2) no(422, 'Nome cliente non valido.'); if (q.url && !/^https:\/\/(maps\.app\.goo\.gl|(www|maps)\.google\.(com|it))\//.test(q.url)) no(422, 'Link Google Maps non valido.');
    const k = chiave(c.name, c.city), trovato = c.mapsUrl ? db.maps.find(x => x.mapsUrl === c.mapsUrl || (chiave(x.name, x.city) === k && x.address === c.address && x.mapsUrl)) : db.maps.find(x => chiave(x.name, x.city) === k);
    if (trovato && chiave(trovato.name, trovato.city) !== k) no(409, 'Il link Google Maps appartiene a una sede diversa. Rileggi il cliente.');
    return { c: trovato ?? c, nuovo: !trovato };
  };
  const condivisi = q => {
    if (q.action === 'list') { const visti = new Set(db.maps.map(c => chiave(c.name, c.city))); return { customers: [...db.maps, ...db.tariffe.filter(t => !visti.has(chiave(t.client, t.city))).map(t => ({ name: t.client, city: t.city, address: '', mapsUrl: '', source: 'manual', operationalNotes: '' }))].sort((a, b) => a.name.localeCompare(b.name, 'it')) }; }
    if (q.action === 'save-link' || q.action === 'save-manual') { const { c, nuovo } = cliente(q); if (nuovo) db.maps.push(c); return { customer: c, created: nuovo }; }
    if (q.action === 'save-priced') {
      if (!centOk(q.cents)) no(422, 'Inserisci una tariffa valida.'); const { c, nuovo } = cliente(q); let t = db.tariffe.find(x => x.client === c.name && x.city === c.city); const cambia = !!t && t.cents !== q.cents;
      if (cambia && t.revision !== q.expectedRevision) no(409, 'Tariffa cambiata: aggiorna e conferma il nuovo importo.'); // atomico: cliente e tariffa insieme o nessuno dei due
      if (nuovo) db.maps.push(c); const rateChanged = !t || cambia; if (!t) t = aggiungi(c.name, c.city, q.cents); else if (cambia) Object.assign(t, { cents: q.cents, revision: t.revision + 1, updatedAt: iso() });
      return { created: nuovo, rateChanged, customer: c, tariff: t };
    }
    if (q.action === 'approval-list') return { requests: db.richieste };
    if (q.action === 'approval-decide') {
      const i = db.richieste.findIndex(r => r.id === q.id), r = db.richieste[i]; if (!r) no(409, 'Richiesta già elaborata o inesistente');
      if (q.decision === 'reject') { db.richieste.splice(i, 1); return { rejected: true }; }
      if (q.decision !== 'approve' || !centOk(q.cents)) no(422, 'Inserisci una tariffa valida.'); const t = db.tariffe.find(x => x.client === r.name && x.city === r.city); if (t && t.cents !== q.cents) no(409, 'Tariffa aziendale già esistente con importo differente: controllare il tariffario');
      const { c, nuovo } = cliente({ ...r, url: r.mapsUrl }); if (nuovo) db.maps.push(c); if (!t) aggiungi(r.name, r.city, q.cents); db.richieste.splice(i, 1); return { approved: true, requestId: r.id };
    }
    no(400, 'Richiesta non valida.');
  };
  const lettore = q => { const l = letture[q.url] ?? db.maps.find(c => c.mapsUrl === q.url); if (!l) no(422, 'Lettura Google Maps non riuscita. Prova a copiare nuovamente il link.'); return { name: l.name, city: l.city, address: l.address, mapsUrl: q.url, warnings: ['Lettura simulata: Google Maps non è stato contattato.'] }; };

  // ——— Documenti e buste paga ———
  const documenti = async (q, h, corpo) => {
    if (/^multipart\/form-data/.test(h['content-type'] || '')) {
      const f = await new Response(corpo, { headers: { 'content-type': h['content-type'] } }).formData(), file = f.get('file'), driverId = f.get('driverId'), category = f.get('category'), year = +f.get('year'), month = f.get('month') ? +f.get('month') : null, label = String(f.get('label') ?? '').trim();
      if (!file?.name || !/\.pdf$/i.test(file.name) || file.size > 8 * 1024 * 1024) no(400, 'Solo PDF fino a 8 MB.'); if (!label || !(year >= 2000 && year <= 2100) || (category === 'cedolino' && !month)) no(400, 'Richiesta non valida.');
      if (driverId !== AUTISTI[0].id) no(403, 'Caricamento PDF consentito soltanto al destinatario di prova.');
      const dati = Buffer.from(await file.arrayBuffer()), v = validatePayrollPdf(new Uint8Array(dati)); if (!v.ok) no(400, v.reason);
      if (db.documenti.some(d => d.driver_id === driverId && d.state !== 'archived' && d.document_year === year && d.dati.equals(dati))) no(409, 'Questo PDF risulta già caricato per il dipendente.');
      const d = { id: randomUUID(), driver_id: driverId, label, category, document_month: month, document_year: year, original_filename: file.name, file_size: dati.length, state: 'draft', created_at: iso(), published_at: null, acknowledged_at: null, first_accessed_at: null, dati }; db.documenti.unshift(d); return { id: d.id, state: 'draft' };
    }
    if (q.action === 'drivers') return { drivers: attivati().filter(d => d.status === 'active').map(d => ({ id: d.id, name: nome(d), phone: d.phone, documents_enabled: d.id === AUTISTI[0].id })) };
    if (q.action === 'list') return { documents: db.documenti.filter(d => (!q.driverId || d.driver_id === q.driverId) && (!q.category || d.category === q.category) && (q.year === undefined || d.document_year === +q.year)).slice(q.offset || 0, (q.offset || 0) + 50).map(({ dati, ...d }) => d) };
    const d = db.documenti.find(x => x.id === q.id); if (!d) no(404, 'Documento non trovato.');
    if (q.action === 'publish') { if (d.state !== 'draft') no(409, 'Documento non pubblicabile.'); d.state = 'published'; d.published_at = iso(); return { id: d.id, state: d.state }; }
    if (q.action === 'revoke') { if (d.state === 'archived') no(409, 'Documento non revocabile.'); d.state = 'archived'; return { id: d.id, state: d.state }; }
    if (q.action === 'download') { if (d.state === 'archived') no(403, 'Documento non disponibile.'); return d.dati; }
    no(q.action === 'acknowledge' ? 403 : 400, 'Operazione non consentita.');
  };
  // ——— Posizionamenti: solo anteprima, nessuna funzione equivalente sul server reale; il Registro non viene toccato ———
  const tariffaSede = s => db.tariffe.find(t => t.client === s.cliente && t.city === s.citta) ?? null, contesto = () => ({ ora: ora(), autisti: new Set(attivati().filter(d => d.status === 'active').map(d => d.id)), tariffa: tariffaSede });
  db.pos = posizionamenti(oggi, contesto());
  const posiziona = q => {
    if (!['list', 'mutate', 'riserva'].includes(q.action)) no(400, 'Richiesta non valida.'); const x = contesto(), { S: S1, ok } = pubblica(db.pos, q.planning, x.ora); db.pos = S1; // da qui in poi nessuna attesa: verifica e scrittura sono un passo solo
    if (q.action === 'riserva') { if (!ok) no(409, 'Planning non aggiornato: container non assegnato, riprova.'); db.pos = riserva(db.pos, q.planning.archivio, Array.isArray(q.numeri) ? q.numeri.slice(0, 500) : [], x.ora); return { ok: true }; }
    if (q.action === 'mutate') { const r = esegui(db.pos, q, { ...x, planning: ok ? n => daArchivi(db.pos, n, x.ora) : null }); db.pos = r.S; return r.esito; }
    const { ricevute, ...S } = db.pos; return { ...S, sedi: S.sedi.map(s => ({ ...s, tariffa: tariffaSede(s)?.cents ?? null })), autisti: attivati().map(d => ({ id: d.id, nome: nome(d), attivo: d.status === 'active' })), aggiornato: ok, oggi, ora: iso() };
  };
  const FUNZIONI = { 'lts-cc-posizionamenti': posiziona, 'lts-phone-auth': accesso, 'lts-driver-onboarding': autisti, 'lts-admin-records': archivio, 'lts-company-report': report, 'lts-company-tariffs': tariffa, 'lts-shared-maps': condivisi, 'lts-maps-reader': lettore, 'lts-payroll': documenti };
  return {
    db, guasti, registro, MAI, oggi,
    revocaSessioni() { for (const s of db.sessioni.values()) s.attiva = false; },
    async gestisci(fn, headers, corpo) {
      let q = {}; try { if (!/^multipart/.test(headers['content-type'] || '')) q = JSON.parse(corpo.toString() || '{}'); } catch { return { status: 400, json: { error: 'Richiesta non valida.' } }; }
      registro.push({ fn, action: q.action ?? 'upload', operation: q.operation, driverId: q.driverId });
      const g = guasti.get(fn + ':' + q.action) ?? guasti.get(fn), f = FUNZIONI[fn];
      try {
        if (typeof g === 'number') no(g, 'Guasto simulato ' + g + '.'); if (!f) no(404, 'Funzione non simulata.');
        if (f !== accesso) admin(headers); const r = await f(q, headers, corpo);
        if (g === 'persa') return MAI; return Buffer.isBuffer(r) ? { status: 200, pdf: r } : { status: 200, json: r };
      } catch (e) { return { status: e.status || 500, json: { error: e.status ? e.message : 'Errore interno dell’anteprima: ' + e.message } }; }
    },
    github: () => ({ workflow_runs: ['LTS Control Center — monitor disponibilita gratuito', 'pages build and deployment'].map(name => ({ name, status: 'completed', conclusion: 'success', run_started_at: iso() })) })
  };
}
