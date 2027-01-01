/** Calendario generale, art. 2 e allegato A del decreto MIT 11/12/2026.
 * Verificato contro la G.U. n. 303 del 31/12/2026. Orari locali Europe/Rome.
 * Non costituisce autorizzazione alla circolazione. */
export const FONTI_DIVIETI_2027=Object.freeze({
 decreto:'DM MIT 282 del 11/12/2026',riscontro:'2027-01-01',stato:'GU_nazionale_verificata',
 pubblicazione:'2026-12-31',gazzettaNumero:303,codiceRedazionale:'26A06751',entrataInVigore:'2026-12-31',fuso:'Europe/Rome',
 gazzetta:'https://www.gazzettaufficiale.it/gazzetta/serie_generale/caricaDettaglio/homePost?dataPubblicazioneGazzetta=2026-12-31&numeroGazzetta=303',
 allegatoA:'https://www.gazzettaufficiale.it/do/gazzetta/downloadPdf?dataPubblicazioneGazzetta=20261231&edizione=0&estensione=pdf&home=true&numeroGazzetta=303&numeroSupplemento=0&progressivo=0&tipoSerie=SG&tipoSupplemento=GU#page=64',
 mantova:'https://prefettura.interno.gov.it/sites/default/files/53/2026-12/decretocircolazionemezzipesanti2027_firmato_0.pdf',
 brescia:'https://prefettura.interno.gov.it/sites/default/files/6/2026-12/decreto-prefettizio-permessi-circolazione-in-deroga-anno-2027.pdf',
 nota:'Allegato A: 81/81 date e fasce coincidenti, 973 ore; 7 agosto confermato 08–22. Verificare eventuali modifiche successive, regimi speciali e condizioni del viaggio.'
});
const special=[
 ['01-01',9,22],['01-06',9,22],['03-26',14,22],['03-27',9,16],['03-29',9,22],['03-30',9,14],
 ['05-01',9,22],['05-29',9,14],['06-02',7,22],
 ['07-10',8,14],['07-17',8,16],['07-23',16,22],['07-24',8,16],['07-30',16,22],['07-31',8,16],
 ['08-06',16,22],['08-07',8,22],['08-13',16,22],['08-14',8,22],['08-21',8,16],['08-28',8,16],
 ['10-02',9,14],['10-04',9,22],['10-30',9,14],['11-01',9,22],
 ['12-04',9,14],['12-08',9,22],['12-23',16,22],['12-25',9,22]
];
const entries=special.map(([data,da,a])=>({data:'2027-'+data,da:da*60,a:a*60}));
for(let t=Date.UTC(2027,0,1);t<Date.UTC(2028,0,1);t+=86400000){const d=new Date(t);if(d.getUTCDay()===0)entries.push({data:d.toISOString().slice(0,10),da:(d.getUTCMonth()>=5&&d.getUTCMonth()<=8?7:9)*60,a:1320});}
export const DIVIETI_2027=Object.freeze(entries.sort((a,b)=>a.data.localeCompare(b.data)).map(Object.freeze));
/** Generic general-barred interval check, not a road permit. Unknown route,
 * mass (maximum authorised mass), date or special regime requires verification.
 * No global port/empty exemption, no ADR or exceptional transport modelling. */
export function verificaDivieto2027({data,da,a,massaKg,extraurbana,regime='ordinario'}={}){
 const valid=typeof data==='string'&&/^2027-\d{2}-\d{2}$/.test(data)&&Number.isFinite(Date.parse(data+'T00:00:00Z'))&&new Date(data+'T00:00:00Z').toISOString().slice(0,10)===data;
 if(!valid||!Number.isSafeInteger(da)||!Number.isSafeInteger(a)||da<0||da>=a||a>1440||!Number.isFinite(massaKg)||massaKg<=0||typeof extraurbana!=='boolean'||regime!=='ordinario')return {stato:'da_verificare',autorizza:false};
 const hit=DIVIETI_2027.find(d=>d.data===data&&da<d.a&&d.da<a);
 if(hit&&massaKg>7500&&extraurbana)return {stato:'divieto_calendario_generale',finestra:hit,autorizza:false,fonte:FONTI_DIVIETI_2027.stato};
 return {stato:'nessuna_intersezione_calendario_generale',autorizza:false,fonte:FONTI_DIVIETI_2027.stato};
}
