import { readFileSync, writeFileSync } from 'node:fs';
const IC = JSON.parse(readFileSync(new URL('./icons.json', import.meta.url)));
const ic = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
// Dati fittizi esclusivamente per il prototipo grafico.
const T = [
  { id: 'V0101', h: '06:30', cli: 'Alfa Logistica', dir: 'import', comp: 'MSC', fmt: '40HC', a: 'Terminal Napoli', b: 'Alfa · Nola', c: 'Deposito Nola', st: 'Pronto', ok: 1, eur: 48, info: 'Disponibilità confermata' },
  { id: 'V0102', h: '08:00', cli: 'Beta Arredi', dir: 'export', comp: 'MAERSK', fmt: '40', a: 'Deposito Nola', b: 'Beta · Acerra', c: 'Terminal Napoli', st: 'Programmato', ok: 1, eur: 52, info: 'Cut-off 14:00' },
  { id: 'V0103', h: '09:30', cli: 'Gamma Food', dir: 'import', comp: 'CMA CGM', fmt: '20', a: 'Terminal Salerno', b: 'Gamma · Battipaglia', c: 'Deposito Salerno', st: 'In attesa', ok: 0, eur: 41, info: 'Disponibilità non confermata' },
  { id: 'V0104', h: '11:00', cli: 'Delta Metalli', dir: 'export', comp: 'MSC', fmt: '40', a: 'Deposito Nola', b: 'Delta · Marcianise', c: 'Terminal Napoli', st: 'Da verificare', ok: 0, eur: 55, info: 'Cut-off da confermare' },
  { id: 'V0105', h: '13:30', cli: 'Epsilon Tessile', dir: 'import', comp: 'MSC', fmt: '40', a: 'Terminal Napoli', b: 'Epsilon · Caserta', c: 'Deposito Nola', st: 'Sgancio + aggancio', ok: 1, eur: 60, info: 'Una sola trasferta' },
  { id: 'V0106', h: '15:00', cli: 'Alfa Logistica', dir: 'export', comp: 'MSC', fmt: '40HC', a: 'Deposito Nola', b: 'Alfa · Nola', c: 'Terminal Napoli', st: 'Programmato', ok: 1, eur: 46, info: 'Cut-off 19:00' },
];
const D = [
  ['Autista 01', 38, [[6.5, 10, 'import', 'Alfa'], [10.5, 14, 'export', 'Beta'], [14.5, 17, 'import', 'Zeta']]],
  ['Autista 02', 35, [[7, 9.5, 'export', 'Delta'], [10, 13.5, 'import', 'Epsilon'], [14, 17.5, 'export', 'Alfa']]],
  ['Autista 03', 33, [[8, 12, 'import', 'Gamma'], [13, 16, 'export', 'Eta']]],
  ['Autista 04', 36, [[6, 9, 'export', 'Theta'], [9.5, 13, 'import', 'Iota'], [13.5, 15.5, 'export', 'Kappa']]],
  ['Autista 05', 31, [[9, 12.5, 'import', 'Lambda'], [14, 18, 'export', 'Mu']]],
  ['Autista 06', 29, [[7.5, 11, 'export', 'Nu'], [12, 14.5, 'import', 'Xi']]],
];
const DL = d => (d === 'export' ? 'EXPORT' : 'IMPORT'), DN = d => (d === 'export' ? 'Carico' : 'Scarico');
const hh = h => `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`;
const LOGO = '<img class="logo" src="../icons/lts-logo.png" alt="LTS">';
const NAV = [['house', 'Home', 'home'], ['truck', 'Viaggi', 'viaggi'], ['calendar-days', 'Programmazione', 'prog'], ['archive', 'Archivio', 'archivio']];
const MORE = ['Anagrafiche', 'Statistiche', 'Configurazione', 'Memoria logistica'];
const stClass = t => (t.ok ? 'ok' : 'warn');
const route = (t, k) => `<span class="rt ${k}"><span class="nd">${t.a}</span><i class="ln ${t.dir === 'import' ? 'full' : 'empty'}"></i><span class="nd cl">${t.b}</span><i class="ln ${t.dir === 'import' ? 'empty' : 'full'}"></i><span class="nd">${t.c}</span></span>`;
const BASE = `
*{box-sizing:border-box;margin:0}html{-webkit-text-size-adjust:100%;scroll-padding-bottom:5rem}
body{font-family:"Inter",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.45;font-feature-settings:"tnum" 1,"cv11" 1;-webkit-font-smoothing:antialiased}
h1,h2,h3{text-wrap:balance;line-height:1.2}p{text-wrap:pretty}button,input,select{font:inherit;color:inherit}button{cursor:pointer}
.ic{flex:none;vertical-align:-3px}.logo{display:block;height:34px;width:auto}
section[data-s]{display:none}section[data-s].on{display:block;animation:in .18s ease-out}@keyframes in{from{opacity:0;transform:translateY(4px)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
button,.btn,input,select{min-height:40px}@media(pointer:coarse){button,.btn,input,select{min-height:44px}}
.ln{display:inline-block;width:22px;height:0;border-top:2px solid currentColor;margin:0 4px;opacity:.55;vertical-align:middle;flex:none}.ln.empty{border-top-style:dashed}.ln.full{border-top-width:3px;opacity:.9}
.btn{text-decoration:none}.f{min-width:0}.f input{min-width:0;width:100%}
.rt{display:flex;align-items:center;min-width:0}.nd{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
`;
const JS = `
const S=[...document.querySelectorAll('[data-s]')],go=()=>{const h=(location.hash||'#home').slice(1);S.forEach(s=>s.classList.toggle('on',s.dataset.s===h));document.querySelectorAll('[data-nav]').forEach(a=>{const n=a.dataset.nav,on=n===h||(n==='viaggi'&&(h==='import'||h==='export'));a.classList.toggle('on',on);on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')})};addEventListener('hashchange',go);go();
document.querySelectorAll('[data-dir]').forEach(b=>b.onclick=()=>location.hash='#'+b.dataset.dir);
document.querySelectorAll('[data-tg]').forEach(b=>b.onclick=()=>b.closest('[data-x]').classList.toggle('open'));`;
const page = (title, css, body) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${title}</title><style>${BASE}${css}</style></head><body>${body}<script>${JS}</script></body></html>`;
const navItems = cls => NAV.map(([i, l, h]) => `<a class="${cls}" data-nav="${h}" href="#${h}">${ic(i, 20)}<span>${l}</span></a>`).join('');
const seg = (cur, cls = 'seg') => `<div class="${cls}" role="group" aria-label="Tipo di viaggio"><button class="ex${cur === 'export' ? ' on' : ''}" data-dir="export">${ic('arrow-right', 16)} EXPORT · Carico</button><button class="im${cur === 'import' ? ' on' : ''}" data-dir="import">${ic('arrow-right', 16)} IMPORT · Scarico</button></div>`;
const FLOW = d => (d === 'export' ? ['Deposito esterno', 'Cliente', 'Porto'] : ['Porto', 'Cliente', 'Deposito esterno']);
export { ic, T, D, DL, DN, hh, LOGO, NAV, BASE, JS, route, stClass, IC };
