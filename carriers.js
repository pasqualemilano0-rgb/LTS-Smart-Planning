export const norm = s => String(s ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleUpperCase('it-IT');
const SEED = [['MSC', 'MSC Mediterranean Shipping Company', 'MSCU', 'https://www.msc.com'], ['MAERSK', 'Maersk', 'MAEU', 'https://www.maersk.com'], ['CMA-CGM', 'CMA CGM', 'CMDU', 'https://www.cma-cgm.com'], ['COSCO', 'COSCO Shipping Lines', 'COSU', 'https://lines.coscoshipping.com'], ['HAPAG', 'Hapag-Lloyd', 'HLCU', 'https://www.hapag-lloyd.com'], ['ONE', 'Ocean Network Express', 'ONEY', 'https://www.one-line.com'], ['EVERGREEN', 'Evergreen Line', 'EGLV', 'https://www.evergreen-line.com'], ['HMM', 'HMM', 'HDMU', 'https://www.hmm21.com'], ['YANG-MING', 'Yang Ming', 'YMLU', 'https://www.yangming.com'], ['ZIM', 'ZIM', 'ZIMU', 'https://www.zim.com'], ['OOCL', 'OOCL', 'OOLU', 'https://www.oocl.com'], ['WAN-HAI', 'Wan Hai Lines', 'WHLC', 'https://www.wanhai.com'], ['PIL', 'Pacific International Lines', 'PCIU', 'https://www.pilship.com'], ['GRIMALDI', 'Grimaldi', null, 'https://www.grimaldi.co'], ['ARKAS', 'Arkas Line', null, 'https://www.arkasline.com.tr'], ['TURKON', 'Turkon Line', null, 'https://www.turkon.com'], ['X-PRESS', 'X-Press Feeders', null, 'https://www.x-pressfeeders.com'], ['UNIFEEDER', 'Unifeeder', null, 'https://www.unifeeder.com'], ['APL', 'APL', 'APLU', 'https://www.apl.com']];
const HUE = i => { const h = i * 360 / SEED.length, a = 0.55 * Math.min(0.38, 1 - 0.38), f = n => { const k = (n + h / 30) % 12, c = 0.38 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(c * 255).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
export const sigla = n => String(n).replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase();
const ALPHA = 'Alphaliner PublicTop100 (https://alphaliner.axsmarine.com/PublicTop100/), consultato 2026-12-17, senza data di pubblicazione visibile';
const GRP = { MSC: 'consolida WEC Lines e Log-In Logistica', MAERSK: 'consolida Hamburg Süd, Alianca, Sealand', 'CMA-CGM': 'gruppo che consolida APL, ANL, CNC, Containerships, MacAndrews, Mercosul, SoFrana', COSCO: 'gruppo che consolida OOCL, Shanghai Pan Asia, Coheung, Diamond Line', HAPAG: 'consolida NileDutch, DAL e la ex UASC', EVERGREEN: 'gruppo che include Italia Marittima', ZIM: 'consolida Gold Star Line', PIL: 'consolida Advance Container Line e Mariana Express Lines', GRIMALDI: 'sede Napoli; consolida Atlantic Container Line e Finnlines', UNIFEEDER: 'consolida Unimed Feeder Services, Feedertech, Shreyas, Transworld Feeders', OOCL: 'consolidata nel gruppo COSCO', APL: 'consolidata nel gruppo CMA CGM' };
const EXTRA = [['IRISL', 'IRISL Group'], ['SINOKOR', 'Sinokor Merchant Marine'], ['TRANSWORLD', 'Transworld Group'], ['JIN-JIANG', 'Shanghai Jin Jiang Shipping'], ['SWIRE', 'Swire Shipping'], ['FESCO', 'FESCO'], ['RIFLINE', 'Rifline'], ['SAMSKIP', 'Samskip'], ['PEEL', 'Peel Ports'], ['GS-LINES', 'GS Lines']];
export const seedCarriers = () => [...SEED.map(([id, nome, codice, sito], i) => ({
  id, nome, codice, sito, colore: HUE(i), logo: null, porti: { NA: 'non verificato', SA: 'non verificato' }, terminali: [], depositi: [], formati: [], ritiro: [], riconsegna: [], regole: '',
  verificato: null, gruppo: GRP[id] ?? '', fonte: 'elenco fornito dal titolare; codice e sito da verificare su fonte ufficiale' + (GRP[id] ? '; gruppo: ' + ALPHA : ''), nota: 'Colore assegnato dall’app (non ufficiale); logo non incluso: diritti d’uso non verificati; alleanza e gruppo mai usati per l’intercambiabilità.'
})), ...EXTRA.map(([id, nome], i) => ({
  id, nome, codice: null, sito: '', colore: '#4a6a80', logo: null, porti: { NA: 'non verificato', SA: 'non verificato' }, terminali: [], depositi: [], formati: [], ritiro: [], riconsegna: [], regole: '', verificato: null, gruppo: '',
  fonte: 'presente in ' + ALPHA + '; operatività a Napoli/Salerno non verificata', nota: 'Colore non ufficiale; logo non incluso; gruppo/alleanza mai usati per l’intercambiabilità.'
}))];
export function carrierMap(list) { const m = {}; for (const c of list) { m[norm(c.nome)] = c; m[norm(c.id)] = c; } return m; }
/** Priorità: operativa verificata a NA/SA, poi uso nei viaggi, poi alfabetico. */
export function search(list, q, use = {}) {
  const n = norm(q), score = c => (c.porti?.NA === 'verificato' || c.porti?.SA === 'verificato' ? 0 : 1);
  return list.filter(c => !n || norm(c.nome).includes(n) || norm(c.id).includes(n) || norm(c.codice).includes(n)).sort((a, b) => score(a) - score(b) || (use[norm(b.nome)] || 0) - (use[norm(a.nome)] || 0) || a.nome.localeCompare(b.nome));
}
export function suggest(c, locs) {
  const own = new Set([...(c.terminali || []), ...(c.depositi || [])]);
  return locs.filter(l => ['porto', 'terminal', 'deposito'].includes(l.tipo)).map(l => {
    const serve = l.compagnie?.length ? l.compagnie.some(x => norm(x) === norm(c.nome) || norm(x) === norm(c.id)) : null;
    const stato = own.has(l.id) || serve === true ? 'compatibile' : serve === false ? 'incompatibile' : 'non verificato';
    return { id: l.id, nome: l.nome, tipo: l.tipo, porto: l.porto, stato };
  }).sort((a, b) => ({ compatibile: 0, 'non verificato': 1, incompatibile: 2 }[a.stato] - { compatibile: 0, 'non verificato': 1, incompatibile: 2 }[b.stato]) || a.nome.localeCompare(b.nome));
}
