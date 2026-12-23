/** Anteprima isolata V7.0: struttura e stili reali dell'app, dati dimostrativi. Nessuna rete, nessun salvataggio, fuori dal pacchetto pubblicato. */
import { nico } from '../desk53.js';
import { intelligenceHtml, compensiHtml, lega70 } from '../viste70.mjs';
import { compensiDemo, intelligenceDemo } from './dati.mjs';
const $ = s => document.querySelector(s), V = { ia: () => intelligenceHtml({ ...intelligenceDemo(), logo: '../icons/lts-logo.png' }), compensi: () => compensiHtml({ ...compensiDemo({ mese: filtri.mese || '2026-12', solo: filtri.autista || null }), solo: filtri.autista, logo: '../icons/lts-logo.png' }) }, filtri = {}, N = [['dots', 'Home'], ['list', 'Viaggi'], ['cal', 'Programmazione'], ['user', 'Clienti'], ['user', 'Autisti'], ['ring', 'Porti'], ['list', 'Terminal']], A = [['dots', 'Compensi autisti', 'compensi'], ['ring', 'Memoria logistica', 'ia'], ['list', 'Archivio'], ['ring', 'Impostazioni']];
let vista = location.hash === '#compensi' ? 'compensi' : 'ia'; const tema = new URLSearchParams(location.search).get('tema'); if (tema) document.documentElement.dataset.theme = tema;
const b = ([i, n, k], c = '') => `<button type="button" class="${c}"${k ? ` data-v="${k}"` : ' disabled'}${k === vista ? ' aria-current="page"' : ''}${n === 'Programmazione' ? ' data-l' : ''}>${nico(i)}<span>${n}</span></button>`;
function render() { document.body.dataset.tab = 'v70'; $('#tabs').innerHTML = N.map((x, i) => b(x, i > 4 ? 'dsk' : '')).join('') + `<details class="alt" open><summary>Altro</summary>${A.map(x => b(x, 'sec')).join('')}</details><div class="mn6">${b(['ring', vista === 'ia' ? 'Compensi' : 'Memoria', vista === 'ia' ? 'compensi' : 'ia'])}</div>`; $('#view').innerHTML = V[vista](); }
$('#tabs').onclick = e => { const k = e.target.closest('[data-v]')?.dataset.v; if (k) { vista = k; scrollTo(0, 0); render(); } };
lega70($('#view'), { filtro: (k, v) => { filtri[k] = v; render(); }, valuta: id => { $('#foot').textContent = 'Proposta ' + id; } }); render();
