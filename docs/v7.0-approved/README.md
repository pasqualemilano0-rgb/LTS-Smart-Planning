# V7.0 — Grafiche approvate LTS Intelligence e Compensi

Riferimenti visivi approvati per PR #27. Usare logo originale LTS e palette esistente di Smart Planning (navy #0e2c46, petrolio #086d7e, fondo #f6fafb, card bianche con contorni leggeri). Queste immagini sono **mockup con dati completamente dimostrativi**, non screenshot di produzione. Non importare i numeri, le proposte o gli stati di esempio in nessun ambiente operativo. Mantenere navigazione e componenti reali, senza ridisegnare app o Registro Viaggi.

## 1. LTS Intelligence desktop e smartphone

![LTS Intelligence desktop e smartphone](LTS_Intelligence_V7.0_Mockup.png)

![Dettaglio smartphone](LTS_Intelligence_V7.0_Smartphone.png)

- Stato apprendimento e ultimo ciclo riuscito; H24 visibile solo quando il servizio è realmente attivo. Stati mancanti o non aggiornati espliciti, nessuno zero fittizio durante sync.
- Indicatori: viaggi storici, osservazioni operative reali, proposte con esito verificato. Confidenza per area, non punteggi soggettivi; dettagli su fonti, numero campioni, freschezza e riscontri.
- Suggerimenti per clienti, autisti, tratte, ritardi, terminal e piazzale, con dati confermati e spiegazione. Ogni proposta resta una proposta fino a conferma autorizzata.
- Confronto previsto/reale solo su misure osservate; laboratorio separato. Posizione = ultimo punto confermato, non GPS.

## 2. Compensi ed equità

![Compensi ed equità](LTS_Intelligence_Compensi_Equita.png)

- Filtri periodo/autista; indicatori monetari in euro con calcolo in centesimi. Obiettivi configurabili (riferimento 35 EUR/giorno, 980 EUR/mese); percorso verso l'obiettivo basato sul calendario, le presenze autorizzate e i giorni rimanenti.
- Grafico orizzontale per tutti gli autisti autorizzati con importi maturati da snapshot realmente registrati, compensi programmati distinti e stimati, linea target e differenza. Valore mancante non equivale a zero. Il grafico deve supportare soggetti sopra obiettivo, sotto obiettivo, dati incompleti e periodi senza dati; non tagliare le barre superiori al target.
- Trend giornaliero: media per giornate lavorate, non media delle medie; evidenziare target. Composizione per viaggi, trasferte, lavorato porto ed extra **solo quando la fonte distingue le categorie**, somma senza doppio conteggio; importi non classificabili separati. Giorni, sabati, doppie prese e tariffe snapshot secondo contratti esistenti.
- Compensazioni intelligenti: proposte motivate per future assegnazioni fattibili e non ancora bloccate. Mostrare residuo prima/dopo, valore incrementale e impatto su tutti gli autisti coinvolti, margini, rischi, compatibilità, disponibilità e confidenza. Non inventare viaggi, modificare compensi già maturati, spostare assegnazioni approvate o superare vincoli. L'operatore piazzale non vede compensi senza autorizzazione.
- UI desktop coerente con screenshot; mobile: card e grafico leggibili, dettagli espandibili, senza scorrimento orizzontale obbligatorio per i controlli principali. Usare testo, simboli e differenze di stile oltre ai colori per accessibilità.

## Consegna a Claude

Realizzare la grafica rispettando docs/V7.0-ADAPTIVE-LOGISTICS-MEMORY.md e docs/V7.0-LTS-INTELLIGENCE.md. Collegare i pannelli alla versione integrata #25/#26, senza duplicare memoria o calcoli; prima di allora usare fixture isolate, non simulazioni nei dati reali. Confrontare schermate effettive desktop/mobile con queste tavole, testare dimensioni, stato di loading, dati vuoti/incompleti, tema, accessibilità, sicurezza per ruoli e somme. Nessuna modifica a LTS Registro Viaggi, merge, deploy, D1/Cron/GPS o costi senza autorizzazione separata.
