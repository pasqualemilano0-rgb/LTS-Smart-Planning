export const NOW_PILOTA=Date.parse('2026-12-25T18:00:00Z');
export function demoCampo73(){
 const data='2026-11-16',autistiAttesi=Array.from({length:25},(_,i)=>'DEMO-'+String(i+1).padStart(2,'0'));
 const turni=autistiAttesi.map((autista,i)=>({data,autista,disponibilita:i>=23?'assente':i===22?'parziale':'intera',riferimento:'EVIDENZA-FIXTURE',pianoId:i>=23?'':'PIANO-DEMO',pianoIl:i>=23?'':'2026-11-15T17:00:00+01:00',inizioTurno:i>=23?'':'2026-11-16T07:00:00+01:00',previsti:i>=23?null:2,completatiPrevisti:i>=23?null:i%5===0?1:2,aggiuntivi:i>=23?null:i%5===0?1:0,appuntamentiValutabili:i>=23?null:2,puntuali:i>=23?null:i%3===0?1:2,kmVuotoPrevisti:i>=23?null:40,kmVuotoEffettivi:i>=23?null:35+i%8,compensoPrevistoCents:i>=23?null:3500,compensoEffettivoCents:i>=23?null:3000+i%5*250,verificaVincoli:i>=23?'da_verificare':'controllo_documentato',portoMattina:i>=23?'ignota':'si',portoPomeriggio:i>=23?'ignota':'no',portoCents:i>=23?null:1500,trasferteCents:i>=23?null:1500+i%5*250,extraCents:i>=23?null:0}));
 return {tipoDati:'sintetici',giornate:[{data,autistiAttesi,riferimentoOrganico:'ORGANICO-FIXTURE',richiesteTotali:50,richiesteAssegnate:46,riferimentoRichieste:'RICHIESTE-FIXTURE'}],turni,now:NOW_PILOTA};
}
export function demoEvidenze73(){
 const evento=(id,autista,sito,arrivo,inizio,fine,uscita)=>({tipoDati:'sintetici',idEvento:id,idViaggio:'V-'+id,autista,data:'2026-11-16',tipo:'terminal',sito,operazione:'ritiro_pieno',arrivo:arrivo&&'2026-11-16T'+arrivo+':00+01:00',inizioServizio:inizio&&'2026-11-16T'+inizio+':00+01:00',fineServizio:fine&&'2026-11-16T'+fine+':00+01:00',uscita:uscita&&'2026-11-16T'+uscita+':00+01:00',statoPause:'ignote',fonte:'fixture',rilevatoIl:'2026-11-16T18:00:00+01:00',verificato:true});
 return [evento('E01','DEMO-01','conateco','07:10','07:30','08:20','08:30'),evento('E02','DEMO-02','conateco','08:00','08:20','09:00','09:10'),evento('E03','DEMO-03','conateco','09:00',null,null,null)];
}
