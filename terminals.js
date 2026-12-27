const DOW = d => (d + 3) % 7;
const norm = s => String(s ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
export const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
export const pt = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '').trim()); if (!m) return null; const v = +m[1] * 60 + +m[2]; return +m[1] <= 24 && +m[2] < 60 && v <= 1440 ? v : null; };
export function parseIntervals(s) {
  const t = String(s ?? '').trim(); if (!t) return [];
  return t.split(/[,;]/).map(x => { const [a, b] = x.split('-').map(pt); if (a == null || b == null || b <= a) throw new Error('Intervallo non valido: ' + x.trim()); return [a, b]; });
}
export const fmtIntervals = a => (a || []).map(([x, y]) => hhmm(x) + '-' + hhmm(y)).join(', ');
const iso = d => new Date(d * 86400000).toISOString().slice(0, 10);
export function easterDay(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(y, mo - 1, da) / 86400000;
}
export function festivi(y) {
  const fx = [[1, 1, 'Capodanno'], [1, 6, 'Epifania'], [4, 25, 'Liberazione'], [5, 1, 'Festa del Lavoro'], [6, 2, 'Festa della Repubblica'], [8, 15, 'Ferragosto'], [11, 1, 'Ognissanti'], [12, 8, 'Immacolata'], [12, 25, 'Natale'], [12, 26, 'Santo Stefano']];
  const o = Object.fromEntries(fx.map(([m, d, n]) => [iso(Date.UTC(y, m - 1, d) / 86400000), n]));
  const e = easterDay(y); o[iso(e)] = 'Pasqua'; o[iso(e + 1)] = 'Lunedì dell’Angelo'; return o;
}
/** Orario ordinario del piazzale unico dichiarato dall'operatore il 25/12.
 * Le festività, domeniche e date antecedenti non sono presunte. */
export const ORARI_PIAZZALE73=Object.freeze({fonte:'dichiarazione operatore',dal:'2026-12-25',feriali:Object.freeze([420,1080]),sabato:Object.freeze([420,780])});
export function orarioPiazzaleDichiarato(data){
 if(typeof data!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(data)||!Number.isFinite(Date.parse(data+'T00:00:00Z'))||new Date(data+'T00:00:00Z').toISOString().slice(0,10)!==data||data<ORARI_PIAZZALE73.dal||festivi(+data.slice(0,4))[data]||data.slice(5)==='10-04'&&+data.slice(0,4)>=2026)return null;
 const dow=new Date(data+'T00:00:00Z').getUTCDay();if(dow===0)return null;
 return dow===6?ORARI_PIAZZALE73.sabato:ORARI_PIAZZALE73.feriali;
}
// Cache privata, limitata: festivi() resta una funzione con risultato nuovo.
const holidayCache=new Map();
const holidayAt=(day,date)=>{const year=new Date(day*86400000).getUTCFullYear();if(!holidayCache.has(year)){if(holidayCache.size>=8)holidayCache.delete(holidayCache.keys().next().value);holidayCache.set(year,festivi(year));}return holidayCache.get(year)[date];};
/** Apertura: null se la struttura non ha orari (non verificabile). Patroni locali e ponti: solo inseriti a mano in `chiusure`. */
export function isOpen(loc, abs) {
  const o = loc?.orari; if (!o && !loc?.chiusure?.length && !loc?.straordinarie?.length) return { ok: true, noData: true };
  const day = Math.floor(abs / 1440), tod = abs - day * 1440, date = iso(day), dow = String(DOW(day));
  for (const c of loc.chiusure || []) if (c.data === date) {
    if (c.da == null && c.a == null) return { ok: false, why: 'chiusura ' + date + (c.motivo ? ' (' + c.motivo + ')' : '') };
    if (tod >= (c.da ?? 0) && tod < (c.a ?? 1440)) return { ok: false, why: 'chiusura intermedia ' + hhmm(c.da ?? 0) + '-' + hhmm(c.a ?? 1440) + (c.motivo ? ' (' + c.motivo + ')' : '') };
  }
  const ex = (loc.straordinarie || []).find(s => s.data === date);
  const fest = holidayAt(day,date);
  let iv, tag = '';
  if (ex) { iv = ex.intervalli; tag = 'apertura straordinaria '; }
  else if (!o) return { ok: true, noData: true };
  else if (fest && loc.chiusoFestivi !== false) return { ok: false, why: 'chiuso per festività (' + fest + ')' };
  else iv = o[dow] ?? o['*'];
  if (!iv) return { ok: true, noData: true };
  if (!iv.length) return { ok: false, why: 'chiuso il giorno ' + ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'][+dow] };
  const hit = iv.find(([a, b]) => tod >= a && tod <= b);
  if (!hit) { const pause = iv.length > 1 && tod > iv[0][1] && tod < iv.at(-1)[0]; return { ok: false, why: tag + (pause ? 'pausa ' + hhmm(iv.find(([a]) => a > tod) ? iv.filter(([, b]) => b <= tod).at(-1)[1] : 0) + '-' + hhmm(iv.find(([a]) => a > tod)[0]) : 'fuori orario ' + fmtIntervals(iv)) }; }
  const li = loc.ultimoIngresso?.[dow] ?? loc.ultimoIngresso?.['*'];
  if (li != null && tod > li && hit === iv.at(-1)) return { ok: false, why: 'oltre ultimo ingresso ' + hhmm(li) };
  return { ok: true };
}
export function normLoc(l) {
  const n = { ...l };
  for (const k of ['lat', 'lon']) if (n[k] === '' || n[k] == null) delete n[k]; else n[k] = +n[k];
  if ((n.lat != null && !(n.lat >= -90 && n.lat <= 90)) || (n.lon != null && !(n.lon >= -180 && n.lon <= 180))) throw new Error('Coordinate GPS non valide');
  for (const k of ['ingresso', 'uscita']) if (n[k] === '' || n[k] == null) delete n[k]; else if (!(+n[k] >= 0)) throw new Error('Tempo ' + k + ' non valido'); else n[k] = +n[k];
  return n;
}
export const isStruct = l => ['porto', 'terminal', 'terminal_esterno', 'deposito'].includes(l?.tipo);
export function carrierProblems(env, t) {
  const out = [], comp = norm(t.compagnia);
  if (!comp) return out;
  const chk = (id, ruolo) => {
    const l = env.loc?.[id]; if (!l) return;
    if (isStruct(l) && l.compagnie?.length && !l.compagnie.some(c => norm(c) === comp)) out.push(['TERMINAL_INCOMPATIBILE', l.nome + ' non serve ' + t.compagnia + ' (' + ruolo + ')']);
  };
  if (!t.mag64) chk(t.ritiro, 'ritiro'); if (t.tipo === 'diretto' || t.riconsegna) chk(t.riconsegna, 'riconsegna'); if (t.tipo === 'sgancio') chk(t.destinazione, 'sgancio');
  const c = env.carr?.[comp];
  if (c) {
    if (!t.mag64 && c.ritiro?.length && !c.ritiro.includes(t.ritiro)) out.push(['COMPAGNIA_INCOMPATIBILE', t.compagnia + ': ritiro consentito solo presso ' + c.ritiro.join(', ')]);
    if (c.riconsegna?.length && t.riconsegna && !c.riconsegna.includes(t.riconsegna)) out.push(['COMPAGNIA_INCOMPATIBILE', t.compagnia + ': riconsegna consentita solo presso ' + c.riconsegna.join(', ')]);
    if (c.formati?.length && !c.formati.includes(t.formato)) out.push(['COMPAGNIA_INCOMPATIBILE', t.compagnia + ': formato ' + t.formato + ' non tra quelli registrati']);
  }
  return out;
}
