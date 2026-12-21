/** V5.3 — Controlli normativi sulle tratte di rientro/trasferimento a fine turno (non coperte da `evaluate`): pausa dopo guida continua, guida giornaliera, impegno, lavoro notturno. Usa solo i parametri di `cfg` (da legal.js, immutabili). */
const notte = (a, b) => { for (let d = Math.floor(a / 1440) - 1; d <= Math.floor(b / 1440); d++) if (a < d * 1440 + 240 && b > d * 1440) return true; return false; };
/** Guida continua residua dall'ultima pausa a fine turno. */
export const guidaContinua = seg => { let s = 0; for (let i = seg.length - 1; i >= 0; i--) { const x = seg[i]; if (x.k === 'pausa') break; if (String(x.k).startsWith('guida')) s += x.to - x.from; } return s; };
/** ev = esito di `evaluate` del turno; ret = minuti di guida aggiuntivi dopo l'ultimo servizio. `sottrai` = guida già inclusa in ev ma non ripetuta. Restituisce fine effettiva (con pause), pause inserite, impegno e motivi. */
export function verificaRientro(ev, ret, cfg, { sottrai = 0 } = {}) {
  const du = ev.duties?.at(-1) ?? { start: ev.seg[0]?.from ?? 0, end: ev.seg.at(-1)?.to ?? 0, drive: ev.drive, work: ev.work }, fine0 = ev.seg.at(-1)?.to ?? du.end;
  const motivi = []; let s = guidaContinua(ev.seg), r = ret, pause = 0;
  while (s + r > cfg.breakAfter) { r -= cfg.breakAfter - s; s = 0; pause++; }
  const fine = fine0 + ret + pause * cfg.breakMin, guida = du.drive - sottrai + ret, span = fine - du.start;
  if (guida > cfg.maxDriveExt) motivi.push(`guida giornaliera con il rientro ${Math.round(guida)} min oltre ${cfg.maxDriveExt}`);
  if (span > cfg.maxSpanReduced) motivi.push(`impegno giornaliero con il rientro ${Math.round(span)} min oltre ${cfg.maxSpanReduced}`);
  if (notte(du.start, fine) && du.work + ret > cfg.nightWork) motivi.push('lavoro notturno oltre il limite con il rientro');
  return { ok: !motivi.length, motivi: motivi, fine, pause, guida, span, esteso: guida > cfg.maxDrive, ridotto: span > cfg.maxSpan };
}
