/** Foglio del piazzale in PDF A4, generato sul dispositivo: solo testo, linee e caselle (font standard, nessuna libreria, nessun invio). */
const W = 595.28, H = 841.89, M = 36, BASE = 52, RIGA = 25, COL = [M, 66, 106, 218, 318, 392, 526];
const oct = s => { let o = ''; for (const ch of String(s).replace(/[’‘]/g, "'").replace(/[—–]/g, '-').replace(/…/g, '...')) { const c = ch.codePointAt(0); o += c === 40 || c === 41 || c === 92 ? '\\' + ch : c > 31 && c < 127 ? ch : c > 159 && c < 256 ? '\\' + c.toString(8) : '?'; } return o; };
/** Larghezza prudente di Helvetica: taglia prima di uscire dalla colonna. */
const largo = (s, k) => [...String(s)].reduce((n, c) => n + (/[A-ZMW@%]/.test(c) ? .72 : /[ilj.,:;|'·!() ]/.test(c) ? .3 : .56), 0) * k, taglia = (s, k, max) => { let t = String(s); if (largo(t, k) <= max) return t; while (t && largo(t + '...', k) > max) t = t.slice(0, -1); return t + '...'; };

/** Distribuisce i gruppi per autista sulle pagine: mai un'intestazione senza righe, «segue» quando il gruppo continua. */
export function impagina(autisti, alto = 150) {
  const pagine = [[]]; let y = alto; const nuova = () => { pagine.push([]); y = 84; };
  for (const a of autisti) a.righe.forEach((r, i) => { const testa = i === 0; if (y + (testa ? 24 : 0) + RIGA > H - BASE) nuova(); if (testa || !pagine.at(-1).length) { pagine.at(-1).push({ y, autista: a.nome + (testa ? '' : ' (segue)'), n: a.righe.length }); y += 24; } pagine.at(-1).push({ y, r }); y += RIGA; if (i === a.righe.length - 1) y += 8; });
  return pagine;
}
export function pdfPiazzale(P, { ora = '', giorno = P.domani } = {}) {
  const via = P.eliminati ?? []; if (!P.confermato || !(P.autisti.length || via.length)) throw new Error('Nessun passaggio confermato al piazzale per domani.');
  const T = P.totali, pagine = impagina([...(via.length ? [{ nome: `NON PREPARARE · tolti dal foglio rev. ${P.precedente}`, righe: via.map(r => ({ ...r, azione: 'ANNULLATO', verso: r.autista })) }] : []), ...P.autisti]), conf = new Date(P.confermato).toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' });
  const flussi = pagine.map((voci, i) => {
    const o = [], t = (x, y, s, k = 10, b = 0) => o.push(`BT /F${b + 1} ${k} Tf ${x.toFixed(1)} ${(H - y).toFixed(1)} Td (${oct(s)}) Tj ET`), linea = y => o.push(`${M} ${(H - y).toFixed(1)} m ${(W - M).toFixed(1)} ${(H - y).toFixed(1)} l S`), box = (x, y, w, h, f) => o.push(`${x} ${(H - y - h).toFixed(1)} ${w} ${h} re ${f}`);
    o.push('0.6 w 0.75 G'); t(M, 46, 'LTS · Preparazione piazzale', i ? 11 : 17, 1); t(i ? 300 : M, i ? 46 : 68, 'Programma di ' + giorno, i ? 11 : 13, 1);
    if (!i) { t(M, 86, `Revisione ${P.revisione}${P.precedente !== undefined ? ` · SOSTITUISCE la ${P.precedente}` : ''} · piano confermato il ${conf} · foglio generato il ${ora}`, 9); t(M, 101, `AGGANCIA ${T.aggancia} · CARICA ${T.carica} · ATTENDI ${T.attendi} · RIENTRI ${T.rientri}` + (T.esclusi ? ` · ${T.esclusi} passaggi NON confermati esclusi` : '') + (via.length ? ` · ${via.length} ANNULLATI` : ''), 9, 1); t(M, 115, 'AGGANCIA = già pronto su rimorchio · CARICA = a terra, da preparare · ATTENDI = non disponibile o da VERIFICARE', 8); }
    const y0 = i ? 68 : 134; ['Seq.', 'Ora', 'Container', 'Tipo', 'Azione', 'Destinazione / nota', 'Fatto'].forEach((s, k) => t(COL[k], y0, s, 8, 1)); linea(y0 + 5);
    for (const v of voci) {
      if (v.autista) { o.push('0.9 0.95 0.96 rg'); box(M, v.y - 4, W - 2 * M, 18, 'f'); o.push('0 g'); t(M + 5, v.y + 9, taglia(v.autista, 11, 380), 11, 1); t(470, v.y + 9, v.n + (v.n === 1 ? ' passaggio' : ' passaggi'), 9); continue; }
      const r = v.r, y = v.y + 12; t(COL[0] + 5, y, r.seq + 'ª'); t(COL[1], y, r.ora, 11, 1); t(COL[2], y, r.numero || 'DA COMUNICARE', 11, 1); t(COL[3], y, taglia(r.tipo, 9, 94), 9); t(COL[4], y - (r.cambiato ? 4 : 0), r.azione, 11, 1); if (r.cambiato) t(COL[4], y + 6, 'CAMBIATO', 7.5, 1); t(COL[5], y - (r.verso ? 4 : 0), taglia(r.verso || r.nota, 9, 128), 9); if (r.verso) t(COL[5], y + 6, taglia(r.nota, 7.5, 128), 7.5);
      o.push('0 G 1 w'); if (r.azione !== 'ANNULLATO') box(COL[6] + 6, v.y - 1, 15, 15, 'S'); else o.push(`${COL[1]} ${(H - y + 3.5).toFixed(1)} m ${COL[4] - 8} ${(H - y + 3.5).toFixed(1)} l S`); o.push('0.6 w 0.75 G'); linea(v.y + RIGA - 5);
    }
    t(M, H - 28, `LTS · piazzale ${P.domani} · revisione ${P.revisione}`, 8); t(W - M - 70, H - 28, `Pagina ${i + 1} di ${pagine.length}`, 8); return o.join('\n');
  });
  const n = flussi.length, obj = ['<</Type/Catalog/Pages 2 0 R/Lang(it-IT)>>', `<</Type/Pages/Count ${n}/Kids[${flussi.map((_, i) => 5 + i * 2 + ' 0 R').join(' ')}]>>`, ...['Helvetica', 'Helvetica-Bold'].map(f => `<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>`), ...flussi.flatMap((s, i) => [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${6 + i * 2} 0 R>>`, `<</Length ${s.length}>>\nstream\n${s}\nendstream`])];
  let f = '%PDF-1.4\n'; const pos = obj.map((x, i) => { const p = f.length; f += `${i + 1} 0 obj\n${x}\nendobj\n`; return p; }), xref = f.length;
  f += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${obj.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`; return new TextEncoder().encode(f);
}
