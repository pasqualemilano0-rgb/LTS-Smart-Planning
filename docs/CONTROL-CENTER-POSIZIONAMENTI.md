# Control Center — Posizionamenti e rotazione con aggancio comunicato

Specifica funzionale additiva alla PR #28. Prevale sulle rappresentazioni precedenti della rotazione. Anteprima con sole fixture; il Registro Viaggi e i servizi di produzione restano invariati. Vedi [tavola 12](control-center-approved/LTS_Posizionamento_Aggancio_Cliente_Demo.png).

## Decisioni operative

1. Il responsabile programma il **posizionamento in consegna**: autista, cliente/sede, appuntamento, origine (piazzale oppure terminal), container da portare se noto, booking/delivery order e direzione. Se il vuoto viene prelevato al terminal, il suo numero può essere inserito in seguito: non inventarlo.
2. Per le sedi con rotazione, il campo del container da agganciare nasce **DA COMUNICARE DAL CLIENTE**. La scelta spetta esclusivamente al cliente, che indica quello pronto. Né LTS Intelligence, né un algoritmo FIFO, né il responsabile scelgono preventivamente un numero. L'algoritmo può stimare capacità e tempi, mai promettere la disponibilità o riservare un numero ignoto.
3. L'autista comunica il numero indicato dal cliente; il responsabile lo registra una volta nel viaggio, con conferma dell'aggancio effettivo. Il sistema collega per identità il container esistente, la relativa posizione confermata, stato pieno/vuoto, booking/delivery order e destinazione. Il booking del container portato e quello del ritirato sono distinti; non duplicare consumo del booking, viaggio o compenso. Se destinazione o booking sono sconosciuti o incongruenti, mostrare esplicitamente «da verificare»: nessuna inferenza di autorizzazione al terminal.
4. Contenitore non ancora pronto, prontezza solo stimata, numero assente/errato (ISO 6346), incoerenza di sede, formato, stato, doppio aggancio o altra prenotazione attiva: nessun confermato fittizio. Gestire la sola eccezione; non imporre una seconda app o un account obbligatorio per il cliente o piazzale. Non bloccare la registrazione di un fatto fisico osservato: conservare il fatto e segnalare l'incongruenza per risoluzione. Non dichiarare una destinazione operativamente autorizzata se non verificata.
5. Il container consegnato resta associato alla sede fino a un successivo evento reale. Esempio: ieri X; ore 08:00 consegna Y e aggancio X; ore 10:00 consegna Z, il cliente può indicare Y **oppure qualsiasi altro container realmente pronto e compatibile**. Se indica W anziché Y, solo W esce, Y rimane presso il cliente. La rotazione attraversa giorni e autisti, non è un obbligo temporale di due ore.
6. **Una sola trasferta per il container portato** nel ciclo sgancio+aggancio, import o export: tariffa aziendale autorevole applicata alla consegna, zero seconda trasferta per l'aggancio. Due container consegnati in due posizionamenti distinti sono due trasferte. Conservare snapshot tariffario, extra realmente spettanti e identità del movimento; correzioni, retry e replay non duplicano il compenso. Lavorato Porto, se dovuto secondo i contratti esistenti, è separato. Non importare importi dimostrativi.
7. Sedi configurabili per modalità diretta, sgancio/aggancio e permanenza lunga. Per le sedi a scarico lungo indicate dall'operatore, usare 4–6 ore come conoscenza iniziale (5 h centrale, 6 h prudenziale); non sono misure osservate né una regola universale. Separare tempo di occupazione del mezzo dalla permanenza del container sganciato; apprendere arrivo, sgancio, prontezza comunicata, aggancio, partenza, eventi terminal, variazioni e ritardi. Simulazioni separate dagli eventi reali.
8. Il terminal di riconsegna e l'accettazione nave/booking devono essere attuali e autorizzati; schedule non equivale ad accettazione. Pieno export in attesa può andare al piazzale se previsto; rientro al terminal solo dopo verifica. Il carrellista vede solo passaggi fisici al piazzale nel PDF confermato, non ritiri diretti terminal né agganci presso clienti. Piazzale: chiusura 18:00; AGGANCIA in quel PDF solo quando il container è fisicamente già preparato sul rimorchio. Se una revisione elimina un passaggio da un foglio già consegnato, evidenziare la cancellazione/revisione, non lasciarla invisibile.

## Contratti e collaudo

- Una sola scheda viaggio, due identità fisiche distinte, eventi con fonte e orario, stato previsto/effettivo separato. Nessun campo di identità inventato per un container non ancora comunicato. Abbinamento e aggiornamenti idempotenti/atomici nel mock; conflitti di revisione non risultano «Salvato». Il numero comunicato ma non ancora fisicamente agganciato non equivale a completamento.
- Casi: ieri/oggi, due autisti, prossimo previsto diverso da quello comunicato, non pronto/nessun numero, pronto ma non disponibile, errore di cifra, altro booking/terminal, doppio invio, due dispositivi, risposta persa, correzione, revoca e cambio profilo. Conferma dell'aggancio di W lascia Y in sede; compenso consegna invariato anche dopo modifiche, una sola trasferta. Nessuna esposizione di dati o tariffe a ruoli non autorizzati.
- 30 autisti/60–90 viaggi sintetici; confronto diretto e rotazione, permanenze 4/5/6 h, vincoli guida/impegno/appuntamenti, chiusura piazzale, cut-off, eccezioni esplicite. Conteggiare ogni richiesta una sola volta; includere non assegnate e ragioni. Non presentare metriche sintetiche come reali.
- Aggiunta confinata all'anteprima isolata #28 e alle fixture; per #26 e #27 definire solo contratti compatibili, non dichiarare sincronizzazione reale. Verificare regressione delle funzioni amministrative, editor fedele, clienti/Maps, tariffe, paghe e sessioni, sicurezza e PDF; build di produzione invariata. Nessun merge, pubblicazione, D1/Cron/GPS, nuova concessione di permessi, modifica al Registro o costo.  
- Esempi esclusivamente sintetici: non pubblicare anagrafiche, clienti, tariffe aziendali, identificativi reali né screenshot della produzione.

## Stato nell'anteprima

- **Regole:** `control-center/posizionamenti.mjs`; pagina `posizionamenti-ui.mjs`; archivio in memoria nel backend simulato (`lts-cc-posizionamenti`), azzerato a ogni avvio. Nessuna funzione equivalente sul server reale.
- **Aggancio:** diventa effettivo solo se il numero coincide con un container presente in quella sede e disponibile. Negli altri casi il fatto resta «Da verificare» e nessun container cambia posizione finché il responsabile non corregge o conferma con un motivo.
- **Trasferta:** una per consegna, fissata alla registrazione dello sgancio; correzioni, ripetizioni e nuovo listino non la cambiano. Extra e Lavorato Porto restano nell'editor del Registro.
- **Permanenza:** 4 / 5 / 6 h iniziali per sede; valori osservati solo da 3 prontezze comunicate, simulazioni escluse.
- **Foglio piazzale:** comprende i posizionamenti confermati con origine piazzale. Un viaggio combinato è stampato solo se entrambi i viaggi sono invariati dalla conferma; anche una modifica alle sole note del secondo richiede una nuova conferma, perché Planning non ne conserva la firma. «VERIFICA» = già su rimorchio per un altro viaggio. I passaggi tolti restano come ANNULLATO.
- **Limiti:** il confronto usa l'ultimo foglio scaricato dallo stesso utente su quel dispositivo; il rientro al piazzale di un container non ancora comunicato non compare nel foglio; i posizionamenti non entrano nel motore di Planning né nella ricerca universale.

## Riferimenti operativi pubblici

- [Maersk: intermodale, drop & swap e live load](https://www.maersk.com/transportation-services/inland-services/intermodal-carrier-haulage)
- [Hapag-Lloyd: deposito di ritiro, booking e terminal di consegna](https://www.hapag-lloyd.com/en/services-information/offices-localinfo/europe/italy/local-info/faq.html)
- [SCT: e-terminal, booking e delivery order](https://www.salernocontainerterminal.com/wp-content/uploads/2016/08/RoadHaulier_IT.pdf)
- [CONATECO: previsione navi e accettazione](https://www.conateco.it/berth-forecast/)
- [DCSA: eventi di trasporto/equipment](https://dcsa.org/standards/track-and-trace)

Le regole economiche specifiche sono requisiti dell'operatore, non tariffe esterne del vettore marittimo.
