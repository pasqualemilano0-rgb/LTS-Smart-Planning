/** All values intentionally synthetic. Never imported into observed cohort. */
export function esempiOsservazioni73(){
 const rows=[];
 for(let i=0;i<20;i++){const data='2026-11-'+String(2+Math.floor(i/4)).padStart(2,'0'),h=(m)=>data+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')+':00+01:00',arr=430+(i%4)*5,inizio=arr+30+i%3*5,fine=inizio+20,uscita=fine+10;
 rows.push({tipoDati:'sintetici',idEvento:'EV-DEMO-'+i,idViaggio:'V-DEMO-'+i,autista:'A-DEMO-'+(i%4+1),data,tipo:'terminal',sito:'conateco',operazione:'ritiro_pieno',arrivo:h(arr),inizioServizio:h(inizio),fineServizio:h(fine),uscita:h(uscita),statoPause:'registrate',pausaPrimaMin:10,pausaDopoMin:0,fonte:'fixture',rilevatoIl:data+'T18:00:00+01:00',verificato:true});}
 rows.push({tipoDati:'sintetici',idEvento:'EV-CLI-DEMO',idViaggio:'V-CLI-DEMO',autista:'A-DEMO-1',data:'2026-11-02',tipo:'cliente',sito:'CLI-ACTION-DEMO',operazione:'scarico_merce',arrivo:'2026-11-02T09:00:00+01:00',inizioServizio:'2026-11-02T09:30:00+01:00',fineServizio:'2026-11-02T13:30:00+01:00',uscita:'2026-11-02T13:40:00+01:00',statoPause:'nessuna',fonte:'fixture',rilevatoIl:'2026-11-02T18:00:00+01:00',verificato:true});
 rows.push({tipoDati:'sintetici',idEvento:'EV-TRANS-DEMO',idViaggio:'V-TRANS-DEMO',autista:'A-DEMO-2',data:'2026-11-02',tipo:'transito',operazione:'carico',da:'MAG-NA',a:'SCT',partenza:'2026-11-02T10:00:00+01:00',arrivoTransito:'2026-11-02T11:10:00+01:00',statoPause:'registrate',pausaTransitoMin:10,fonte:'fixture',rilevatoIl:'2026-11-02T18:00:00+01:00',verificato:true});
 return rows;
}
