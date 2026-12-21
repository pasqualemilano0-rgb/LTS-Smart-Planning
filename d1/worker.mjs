/** LTS Smart Planning V6.1 — Worker API protetta su Cloudflare D1 (archivio autorevole). DISABILITATO finché D1_ATTIVO !== '1'. Nessun cron, nessuna risorsa creata da questo file. */
const TAB = { viaggi: 'uid', autisti: 'id', strutture: 'id', assegnazioni: 'viaggio_uid', osservazioni: 'id', config: 'id', lapidi: 'id' };
const ORDINE = ['autisti', 'strutture', 'viaggi', 'assegnazioni', 'osservazioni', 'config', 'lapidi'];
export const LIMITI = { richieste: 100000, righe_lette: 5000000, righe_scritte: 100000, archivio_byte: 5e9 };
const SOGLIA_ATTENZIONE = 0.8, SOGLIA_BLOCCO = 0.9, MAX_CORPO = 1 << 20, MAX_CAMBI = 200, MAX_BODY = 256 * 1024, PARTE = 400000, MAX_BACKUP = 7;
const enc = new TextEncoder(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha = async t => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)));
const risp = (stato, o, extra = {}) => new Response(JSON.stringify(o), { status: stato, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra } });
const oggi = () => new Date().toISOString().slice(0, 10), ora = () => new Date().toISOString();
const sano = m => String(m ?? '').replace(/[^\w .:,'()-]/g, '').slice(0, 120);

function valida(c) {
  if (!c || typeof c !== 'object' || !(c.t in TAB) || typeof c.k !== 'string' || !c.k.length || c.k.length > 200) return 'cambiamento non valido';
  if (!['put', 'del'].includes(c.op) || !Number.isInteger(c.base) || c.base < 0) return 'operazione o revisione non valida';
  if (c.t === 'osservazioni' || c.t === 'lapidi') { if (c.op !== 'put' || c.base !== 0) return c.t + ': solo inserimento'; }
  if (c.body === undefined || JSON.stringify(c.body).length > MAX_BODY) return 'corpo assente o troppo grande';
  if (c.body && typeof c.body === 'object' && (c.body.fonte === 'lts' || c.body.vlts)) return 'dati LTS non ammessi: il Registro Viaggi resta isolato';
  if (c.t === 'viaggi' && (typeof c.body?.id !== 'string' || (c.sosp !== undefined && c.sosp !== 0 && c.sosp !== 1))) return 'viaggio senza numero';
  if (c.t === 'assegnazioni' && typeof c.body?.autista !== 'string') return 'assegnazione senza autista';
  return null;
}
const SCRIVI = {
  viaggi: [c => `INSERT INTO viaggi (uid, id, sospeso, rev, eliminato, body) VALUES (?, ?, ?, 1, ?, ?)`, c => [c.k, c.num, c.sosp ?? 0, c.op === 'del' ? 1 : 0, JSON.stringify(c.body)], c => `UPDATE viaggi SET id = ?, sospeso = ?, eliminato = ?, body = ?, rev = rev + 1 WHERE uid = ?`, c => [c.num, c.sosp ?? 0, c.op === 'del' ? 1 : 0, JSON.stringify(c.body), c.k]],
  assegnazioni: [c => `INSERT INTO assegnazioni (viaggio_uid, autista_id, rev, eliminato, body) VALUES (?, ?, 1, ?, ?)`, c => [c.k, c.aut, c.op === 'del' ? 1 : 0, JSON.stringify(c.body)], c => `UPDATE assegnazioni SET autista_id = ?, eliminato = ?, body = ?, rev = rev + 1 WHERE viaggio_uid = ?`, c => [c.aut, c.op === 'del' ? 1 : 0, JSON.stringify(c.body), c.k]],
};
for (const t of ['autisti', 'strutture']) SCRIVI[t] = [c => `INSERT INTO ${t} (id, rev, eliminato, body) VALUES (?, 1, ?, ?)`, c => [c.k, c.op === 'del' ? 1 : 0, JSON.stringify(c.body)], c => `UPDATE ${t} SET eliminato = ?, body = ?, rev = rev + 1 WHERE id = ?`, c => [c.op === 'del' ? 1 : 0, JSON.stringify(c.body), c.k]];
SCRIVI.config = [c => `INSERT INTO config (id, rev, body) VALUES (?, 1, ?)`, c => [c.k, JSON.stringify(c.body)], c => `UPDATE config SET body = ?, rev = rev + 1 WHERE id = ?`, c => [JSON.stringify(c.body), c.k]];

async function quotaOggi(DB) { return (await DB.prepare('SELECT richieste, righe_lette, righe_scritte FROM quota WHERE giorno = ?').bind(oggi()).first()) ?? { richieste: 0, righe_lette: 0, righe_scritte: 0 }; }
const perc = u => Object.fromEntries(['richieste', 'righe_lette', 'righe_scritte'].map(k => [k, +(u[k] / LIMITI[k]).toFixed(4)]));
const statoQuota = p => { const m = Math.max(...Object.values(p)); return m >= SOGLIA_BLOCCO ? 'critico' : m >= SOGLIA_ATTENZIONE ? 'attenzione' : 'ok'; };
const contaQuota = (DB, richieste, lette, scritte) => DB.prepare('INSERT INTO quota (giorno, richieste, righe_lette, righe_scritte) VALUES (?, ?, ?, ?) ON CONFLICT(giorno) DO UPDATE SET richieste = richieste + excluded.richieste, righe_lette = righe_lette + excluded.righe_lette, righe_scritte = righe_scritte + excluded.righe_scritte').bind(oggi(), richieste, lette, scritte).run().catch(() => {});
async function archivioByte(DB) { try { const r = await DB.prepare('SELECT (SELECT page_count FROM pragma_page_count) * (SELECT page_size FROM pragma_page_size) AS b').first(); return r?.b ?? null; } catch { return null; } }

async function leggiRiga(DB, t, k, n = 0) { const r = await DB.prepare(`SELECT * FROM ${t} WHERE ${TAB[t]} = ?`).bind(k).first(); return r && formato(t, r, n); }
const formato = (t, r, n = 0) => ({ t, k: r[TAB[t]].slice(n), rev: r.rev, eliminato: r.eliminato ?? 0, ...(t === 'viaggi' ? { sosp: r.sospeso } : {}), body: JSON.parse(r.body) });

async function push(env, ses, corpo) {
  const { DB } = env, P = ses.profilo + '|', N = P.length; if (typeof corpo?.client !== 'string' || corpo.client.length > 64 || !corpo.client) return risp(400, { errore: 'client non valido' });
  if (typeof corpo.opid !== 'string' || corpo.opid.length < 8 || corpo.opid.length > 100) return risp(400, { errore: 'opid non valido' });
  const cambi = corpo.changes; if (!Array.isArray(cambi) || !cambi.length || cambi.length > MAX_CAMBI) return risp(400, { errore: 'da 1 a ' + MAX_CAMBI + ' cambiamenti' });
  const viste = new Set(); for (const c of cambi) { const e = valida(c); if (e) return risp(400, { errore: e }); const id = c.t + '|' + c.k; if (viste.has(id)) return risp(400, { errore: 'chiave ripetuta nella stessa operazione' }); viste.add(id); }
  const opid = P + corpo.opid, gia = await DB.prepare('SELECT esito FROM operazioni WHERE opid = ?').bind(opid).first(); if (gia) return risp(200, { ...JSON.parse(gia.esito), replay: true });
  const q = await quotaOggi(DB), p = perc(q); if (p.righe_scritte >= SOGLIA_BLOCCO || p.richieste >= SOGLIA_BLOCCO) return risp(429, { errore: 'quota gratuita quasi esaurita: scritture sospese', quota: p }, { 'retry-after': '3600' });
  const revs = {}, st = [], orig = cambi, ext = cambi.map(c => ({ ...c, k: P + c.k, num: c.t === 'viaggi' ? P + c.body.id : undefined, aut: c.t === 'assegnazioni' ? P + c.body.autista : undefined }));
  for (const c of ext) {
    const T = c.t, K = TAB[T], id = T + '|' + c.k.slice(N);
    if (T === 'osservazioni') { st.push(DB.prepare('INSERT OR IGNORE INTO osservazioni (id, rev, eliminato, body) VALUES (?, 1, 0, ?)').bind(c.k, JSON.stringify(c.body))); revs[id] = 1; continue; }
    if (T === 'lapidi') { st.push(DB.prepare('INSERT INTO lapidi (id, rev, body) VALUES (?, 1, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body, rev = lapidi.rev + 1 WHERE excluded.body > lapidi.body').bind(c.k, JSON.stringify(c.body))); continue; }
    st.push(DB.prepare(c.base === 0 ? `INSERT INTO guardia (ok) SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM ${T} WHERE ${K} = ?) THEN 1 END` : `INSERT INTO guardia (ok) SELECT CASE WHEN EXISTS (SELECT 1 FROM ${T} WHERE ${K} = ? AND rev = ?) THEN 1 END`).bind(...(c.base === 0 ? [c.k] : [c.k, c.base])));
    const [ins, bi, upd, bu] = SCRIVI[T]; st.push(c.base === 0 ? DB.prepare(ins(c)).bind(...bi(c)) : DB.prepare(upd(c)).bind(...bu(c))); revs[id] = c.base + 1;
  }
  st.push(DB.prepare('INSERT INTO operazioni (opid, client, ts, esito) VALUES (?, ?, ?, ?)').bind(opid, corpo.client, ora(), JSON.stringify({ ok: true, revs })));
  let res; try { res = await DB.batch(st); } catch (e) {
    const m = String(e?.message ?? e);
    if (/operazioni|guardia|UNIQUE|PRIMARY KEY/.test(m)) { const g = await DB.prepare('SELECT esito FROM operazioni WHERE opid = ?').bind(opid).first(); if (g) return risp(200, { ...JSON.parse(g.esito), replay: true }); }
    if (/guardia/.test(m) || /UNIQUE constraint failed: (viaggi\.id|autisti\.id|strutture\.id|config\.id|viaggi\.uid|assegnazioni\.viaggio_uid)/.test(m)) {
      const conflitti = []; for (const c of ext) { if (!TAB[c.t] || c.t === 'osservazioni' || c.t === 'lapidi') continue; const r = await leggiRiga(DB, c.t, c.k, N); if (r && r.rev !== c.base) conflitti.push(r); else if (!r && c.base > 0) conflitti.push({ t: c.t, k: c.k.slice(N), rev: 0, eliminato: 1, body: null }); }
      if (/viaggi\.id/.test(m)) for (const c of ext.filter(x => x.t === 'viaggi')) { const r = await DB.prepare('SELECT * FROM viaggi WHERE id = ? AND eliminato = 0 AND sospeso = 0 AND uid <> ?').bind(c.num, c.k).first(); if (r) conflitti.push({ ...formato('viaggi', r, N), numero: true }); }
      return risp(409, { errore: 'conflitto di revisione', conflitti });
    }
    if (/FOREIGN KEY|CHECK constraint|RAISE|abort|eliminat|UNIQUE/i.test(m)) return risp(422, { errore: 'vincolo di integrità violato', dettaglio: sano(m) });
    return risp(500, { errore: 'errore interno' });
  }
  const scritte = res.reduce((n, r) => n + (r.meta?.rows_written ?? 0), 0); await contaQuota(DB, 1, 0, scritte);
  return risp(200, { ok: true, revs, seq: (await DB.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM registro').first()).s });
}

async function pull(env, ses, url) {
  const { DB } = env, P = ses.profilo + '|', N = P.length, da = Math.max(0, parseInt(url.searchParams.get('since') ?? '0', 10) || 0), lim = Math.min(500, Math.max(1, parseInt(url.searchParams.get('limit') ?? '200', 10) || 200));
  const { results } = await DB.prepare('SELECT tabella, chiave, MAX(seq) AS seq FROM registro WHERE seq > ? AND substr(chiave, 1, ?) = ? GROUP BY tabella, chiave ORDER BY seq LIMIT ?').bind(da, N, P, lim + 1).all();
  const altri = results.length > lim, pagina = results.slice(0, lim), righe = [];
  if (pagina.length) { const rr = await DB.batch(pagina.map(x => DB.prepare(`SELECT * FROM ${x.tabella} WHERE ${TAB[x.tabella]} = ?`).bind(x.chiave))); pagina.forEach((x, i) => { const r = rr[i].results[0]; if (r) righe.push({ ...formato(x.tabella, r, N), seq: x.seq }); }); }
  if (righe.length >= 100) await contaQuota(DB, 0, righe.length, 0);
  return risp(200, { righe, seq: pagina.length ? pagina[pagina.length - 1].seq : da, altri });
}

async function tutto(DB, P) { const r = await DB.batch(ORDINE.map(t => DB.prepare(`SELECT * FROM ${t} WHERE substr(${TAB[t]}, 1, ?) = ? ORDER BY ${TAB[t]}`).bind(P.length, P))); return Object.fromEntries(ORDINE.map((t, i) => [t, r[i].results])); }
export async function riepilogo(DB, profilo) {
  const P = profilo + '|', N = P.length, dati = await tutto(DB, P), out = {};
  for (const t of ORDINE) { const vive = dati[t].filter(r => !r.eliminato).sort((a, b) => (a[TAB[t]] < b[TAB[t]] ? -1 : a[TAB[t]] > b[TAB[t]] ? 1 : 0)); out[t] = { n: vive.length, eliminati: dati[t].length - vive.length, sum: await sha(vive.map(r => r[TAB[t]].slice(N) + '\n' + r.body).join('\n')) }; }
  return out;
}
async function creaBackup(DB, profilo, motivo) {
  const dati = await tutto(DB, profilo + '|'), testo = JSON.stringify(dati), sum = await sha(testo), righe = ORDINE.reduce((n, t) => n + dati[t].length, 0), parti = []; for (let i = 0; i < testo.length; i += PARTE) parti.push(testo.slice(i, i + PARTE)); if (!parti.length) parti.push('');
  const r = await DB.prepare('INSERT INTO backup (ts, motivo, sum, righe, parti, profilo) VALUES (?, ?, ?, ?, ?, ?)').bind(ora(), motivo, sum, righe, parti.length, profilo).run(), id = r.meta.last_row_id;
  try { await DB.batch(parti.map((b, n) => DB.prepare('INSERT INTO backup_parti (backup_id, n, body) VALUES (?, ?, ?)').bind(id, n, b))); } catch (e) { await DB.prepare('DELETE FROM backup WHERE id = ?').bind(id).run(); throw e; }
  await DB.prepare('DELETE FROM backup WHERE profilo = ? AND id NOT IN (SELECT id FROM backup WHERE profilo = ? ORDER BY id DESC LIMIT ?)').bind(profilo, profilo, MAX_BACKUP).run(); await contaQuota(DB, 1, 0, righe + parti.length + 2);
  return { id, sum, righe, parti: parti.length };
}
async function leggiBackup(DB, profilo, id) {
  const b = await DB.prepare('SELECT * FROM backup WHERE id = ? AND profilo = ?').bind(id, profilo).first(); if (!b) return { errore: 'backup inesistente' };
  const { results } = await DB.prepare('SELECT n, body FROM backup_parti WHERE backup_id = ? ORDER BY n').bind(id).all(); if (results.length !== b.parti || results.some((x, i) => x.n !== i)) return { errore: 'backup incompleto' };
  const testo = results.map(x => x.body).join(''); if ((await sha(testo)) !== b.sum) return { errore: 'somma di controllo non valida' };
  let dati; try { dati = JSON.parse(testo); } catch { return { errore: 'backup non leggibile' }; } return { b, dati };
}
async function ripristina(env, ses, id) {
  const { DB } = env, P = ses.profilo + '|', N = P.length, l = await leggiBackup(DB, ses.profilo, id); if (l.errore) return risp(409, { errore: l.errore });
  const sicurezza = await creaBackup(DB, ses.profilo, 'prima-ripristino'), att = await tutto(DB, P), st = [], dati = l.dati;
  st.push(DB.prepare('INSERT INTO guardia (ok) SELECT CASE WHEN (SELECT sum FROM backup WHERE id = ? AND profilo = ?) = ? THEN 1 END').bind(id, ses.profilo, l.b.sum));
  const lap = new Set(att.lapidi.map(x => x.id.slice(N))), nel = new Set();
  for (const t of ['assegnazioni', 'viaggi', 'autisti', 'strutture']) { const K = TAB[t], inB = new Set((dati[t] ?? []).map(r => r[K])); for (const r of att[t]) if ((!inB.has(r[K]) || ((t === 'viaggi' || t === 'assegnazioni') && lap.has('u:' + r[K].slice(N)))) && !r.eliminato) st.push(DB.prepare(`UPDATE ${t} SET eliminato = 1, rev = rev + 1 WHERE ${K} = ?`).bind(r[K])); }
  for (const r of dati.autisti ?? []) st.push(DB.prepare('INSERT INTO autisti (id, rev, eliminato, body) VALUES (?, 1, ?, ?) ON CONFLICT(id) DO UPDATE SET eliminato = excluded.eliminato, body = excluded.body, rev = autisti.rev + 1').bind(r.id, r.eliminato, r.body));
  for (const r of dati.strutture ?? []) st.push(DB.prepare('INSERT INTO strutture (id, rev, eliminato, body) VALUES (?, 1, ?, ?) ON CONFLICT(id) DO UPDATE SET eliminato = excluded.eliminato, body = excluded.body, rev = strutture.rev + 1').bind(r.id, r.eliminato, r.body));
  for (const r of dati.viaggi ?? []) { if (lap.has('u:' + r.uid.slice(N))) { nel.add(r.uid); continue; } st.push(DB.prepare('INSERT INTO viaggi (uid, id, sospeso, rev, eliminato, body) VALUES (?, ?, ?, 1, ?, ?) ON CONFLICT(uid) DO UPDATE SET id = excluded.id, sospeso = excluded.sospeso, eliminato = excluded.eliminato, body = excluded.body, rev = viaggi.rev + 1').bind(r.uid, r.id, r.sospeso, r.eliminato, r.body)); }
  for (const r of dati.assegnazioni ?? []) { if (nel.has(r.viaggio_uid)) continue; st.push(DB.prepare('INSERT INTO assegnazioni (viaggio_uid, autista_id, rev, eliminato, body) VALUES (?, ?, 1, ?, ?) ON CONFLICT(viaggio_uid) DO UPDATE SET autista_id = excluded.autista_id, eliminato = excluded.eliminato, body = excluded.body, rev = assegnazioni.rev + 1').bind(r.viaggio_uid, r.autista_id, r.eliminato, r.body)); }
  for (const r of dati.osservazioni ?? []) st.push(DB.prepare('INSERT OR IGNORE INTO osservazioni (id, rev, eliminato, body) VALUES (?, 1, 0, ?)').bind(r.id, r.body));
  for (const r of dati.config ?? []) st.push(DB.prepare('INSERT INTO config (id, rev, body) VALUES (?, 1, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body, rev = config.rev + 1').bind(r.id, r.body));
  for (const r of dati.lapidi ?? []) st.push(DB.prepare('INSERT OR IGNORE INTO lapidi (id, rev, body) VALUES (?, 1, ?)').bind(r.id, r.body));
  try { const res = await DB.batch(st); await contaQuota(DB, 1, 0, res.reduce((n, r) => n + (r.meta?.rows_written ?? 0), 0)); } catch (e) { return risp(422, { errore: 'ripristino annullato (stato invariato)', dettaglio: sano(e?.message), sicurezza: sicurezza.id }); }
  return risp(200, { ok: true, sicurezza: sicurezza.id, riepilogo: await riepilogo(DB, ses.profilo) });
}

const SESSIONE_MS = 8 * 3600e3, RIVERIFICA_MS = 10 * 60e3, PROFILO = /^[a-z0-9_-]{1,40}$/, hash = t => sha('lts-d1-sessione:' + t);
const token = () => { const b = crypto.getRandomValues(new Uint8Array(32)); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); };
const audit = (DB, utente, evento, dettaglio = '') => DB.prepare('INSERT INTO audit (ts, utente_id, evento, dettaglio) VALUES (?, ?, ?, ?)').bind(ora(), utente ?? '', evento, sano(dettaglio)).run().catch(() => {});
/** Verifica presso LTS (sorgente dell'identità e della revoca) il token di accesso personale: amministratore attivo con Authenticator confermato. Nessun segreto condiviso: solo l'identificatore pubblico del gateway. */
async function verificaLts(env, lts) {
  if (typeof lts !== 'string' || lts.length < 8 || lts.length > 4096 || !/^[\w.~+/-]+=*$/.test(lts)) return { ok: false, motivo: 'credenziale LTS non valida' };
  let r, d; try { r = await fetch(env.LTS_AUTH_URL, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', apikey: env.LTS_AUTH_KEY ?? '', authorization: 'Bearer ' + lts }, body: JSON.stringify({ action: 'session' }), signal: AbortSignal.timeout(8000) }); d = await r.json(); } catch { return { ok: false, motivo: 'LTS non raggiungibile', transitorio: true }; }
  if (!r.ok || d?.active !== true || d.role !== 'admin' || d.mfa_enrolled !== true || d.mfa_verified !== true || typeof d.user_id !== 'string' || !d.user_id) return { ok: false, motivo: 'sessione LTS non valida o Authenticator non confermato' };
  return { ok: true, utente: d.user_id };
}
async function accedi(env, corpo) {
  const { DB } = env, v = await verificaLts(env, corpo?.lts_token); if (!v.ok) return risp(v.transitorio ? 503 : 401, { errore: v.motivo });
  const prof = String(corpo.profilo || 'base').toLowerCase(), u = await DB.prepare('SELECT id, profili, attivo FROM utenti WHERE id = ?').bind(v.utente).first();
  if (!u || !u.attivo) { await audit(DB, v.utente, 'accesso-negato', 'utente non abilitato'); return risp(403, { errore: 'utente non abilitato a D1' }); }
  let profili; try { profili = JSON.parse(u.profili); } catch { profili = []; }
  if (!PROFILO.test(prof) || !profili.includes(prof)) { await audit(DB, v.utente, 'accesso-negato', 'profilo non consentito'); return risp(403, { errore: 'profilo non consentito' }); }
  const t = token(), ts = Date.now();
  await DB.batch([DB.prepare('INSERT INTO sessioni (hash, utente_id, profilo, creata, scade, ultimo_uso, lts_verificato, revocata) VALUES (?, ?, ?, ?, ?, ?, ?, 0)').bind(await hash(t), v.utente, prof, ts, ts + SESSIONE_MS, ts, ts), DB.prepare('DELETE FROM sessioni WHERE scade < ? OR revocata = 1 AND ultimo_uso < ?').bind(ts - 86400e3, ts - 86400e3)]);
  await audit(DB, v.utente, 'accesso', prof); return risp(200, { ok: true, sessione: t, scade: ts + SESSIONE_MS, profilo: prof });
}
/** Sessione individuale: hash del token (mai il token), scadenza, revoca, utente ancora abilitato; ogni RIVERIFICA_MS serve una nuova prova LTS (revoca LTS ⇒ sessione chiusa). */
async function sessione(env, req) {
  const a = req.headers.get('authorization') ?? ''; if (!a.startsWith('Bearer ') || a.length < 40 || a.length > 200) return { err: risp(401, { errore: 'non autorizzato' }) };
  const { DB } = env, h = await hash(a.slice(7)), s = await DB.prepare('SELECT s.*, u.attivo FROM sessioni s JOIN utenti u ON u.id = s.utente_id WHERE s.hash = ?').bind(h).first(), ts = Date.now();
  if (!s || s.revocata || !s.attivo || s.scade < ts) return { err: risp(401, { errore: 'sessione non valida, scaduta o revocata' }) };
  if (ts - s.lts_verificato > RIVERIFICA_MS) return { err: risp(401, { errore: 'rinnovo-lts-richiesto' }) };
  if (ts - s.ultimo_uso > 300e3) await DB.prepare('UPDATE sessioni SET ultimo_uso = ? WHERE hash = ?').bind(ts, h).run();
  return { s: { hash: h, utente: s.utente_id, profilo: s.profilo } };
}
async function rinnova(env, req, corpo) {
  const { DB } = env, a = req.headers.get('authorization') ?? '', h = a.startsWith('Bearer ') ? await hash(a.slice(7)) : '', s = await DB.prepare('SELECT s.*, u.attivo FROM sessioni s JOIN utenti u ON u.id = s.utente_id WHERE s.hash = ?').bind(h).first(), ts = Date.now();
  if (!s || s.revocata || !s.attivo || s.scade < ts) return risp(401, { errore: 'sessione non valida, scaduta o revocata' });
  const v = await verificaLts(env, corpo?.lts_token);
  if (!v.ok || v.utente !== s.utente_id) { if (!v.transitorio) { await DB.prepare('UPDATE sessioni SET revocata = 1 WHERE utente_id = ?').bind(s.utente_id).run(); await audit(DB, s.utente_id, 'revoca-lts', 'verifica LTS fallita'); } return risp(v.transitorio ? 503 : 401, { errore: v.motivo ?? 'identità LTS non corrispondente' }); }
  await DB.prepare('UPDATE sessioni SET lts_verificato = ?, ultimo_uso = ? WHERE hash = ?').bind(ts, ts, h).run(); return risp(200, { ok: true });
}

export default {
  async fetch(req, env) {
    if (env.D1_ATTIVO !== '1') return risp(503, { errore: 'D1 disabilitato: attivazione consentita solo dopo il GO indipendente' });
    if (!env.DB || !env.LTS_AUTH_URL || !/^https:\/\//.test(env.LTS_AUTH_URL) && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(env.LTS_AUTH_URL)) return risp(503, { errore: 'configurazione incompleta' });
    const url = new URL(req.url), origine = req.headers.get('origin'), cors = origine && origine === env.ORIGINE_CONSENTITA ? { 'access-control-allow-origin': origine, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST', vary: 'origin' } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const conCors = r => { for (const [k, v] of Object.entries(cors)) r.headers.set(k, v); return r; }, p = url.pathname;
    try {
      let corpo = null;
      if (req.method === 'POST') { const testo = await req.text(); if (testo.length > MAX_CORPO) return conCors(risp(413, { errore: 'corpo troppo grande' })); try { corpo = JSON.parse(testo); } catch { return conCors(risp(400, { errore: 'JSON non valido' })); } }
      if (req.method === 'POST' && p === '/v1/auth/login') return conCors(await accedi(env, corpo));
      if (req.method === 'POST' && p === '/v1/auth/rinnova') return conCors(await rinnova(env, req, corpo));
      const { s: ses, err } = await sessione(env, req); if (err) return conCors(err);
      if (req.method === 'POST' && p === '/v1/auth/logout') { await env.DB.prepare('UPDATE sessioni SET revocata = 1 WHERE hash = ?').bind(ses.hash).run(); await audit(env.DB, ses.utente, 'uscita'); return conCors(risp(200, { ok: true })); }
      if (req.method === 'GET') {
        if (p === '/v1/pull') return conCors(await pull(env, ses, url));
        if (p === '/v1/riepilogo') return conCors(risp(200, await riepilogo(env.DB, ses.profilo)));
        if (p === '/v1/quota') { const u = await quotaOggi(env.DB), pc = perc(u), b = await archivioByte(env.DB); return conCors(risp(200, { giorno: oggi(), usati: u, limiti: LIMITI, percentuali: pc, archivio_byte: b, archivio_perc: b == null ? null : +(b / LIMITI.archivio_byte).toFixed(6), stato: statoQuota(pc) })); }
        if (p === '/v1/backup') return conCors(risp(200, (await env.DB.prepare('SELECT id, ts, motivo, sum, righe, parti FROM backup WHERE profilo = ? ORDER BY id DESC').bind(ses.profilo).all()).results));
        const m = /^\/v1\/backup\/(\d+)\/verifica$/.exec(p); if (m) { const l = await leggiBackup(env.DB, ses.profilo, +m[1]); return conCors(l.errore ? risp(409, { ok: false, errore: l.errore }) : risp(200, { ok: true, righe: l.b.righe, sum: l.b.sum })); }
      } else if (req.method === 'POST') {
        if (p === '/v1/push') return conCors(await push(env, ses, corpo));
        if (p === '/v1/backup') { const q = perc(await quotaOggi(env.DB)); if (q.righe_scritte >= SOGLIA_BLOCCO) return conCors(risp(429, { errore: 'quota gratuita quasi esaurita', quota: q })); return conCors(risp(200, { ok: true, ...(await creaBackup(env.DB, ses.profilo, 'manuale')) })); }
        if (p === '/v1/ripristino') { if (corpo?.conferma !== true || !Number.isInteger(corpo.id)) return conCors(risp(400, { errore: 'serve {id, conferma:true}' })); await audit(env.DB, ses.utente, 'ripristino', String(corpo.id)); return conCors(await ripristina(env, ses, corpo.id)); }
      }
      return conCors(risp(404, { errore: 'percorso inesistente' }));
    } catch (e) { return conCors(risp(500, { errore: 'errore interno' })); }
  },
};
