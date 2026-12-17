---
name: lts-predictive-eta
description: ETA probabile/prudenziale con intervallo e probabilità di puntualità (eta.js). Caricare solo per questo ambito.
---
# lts-predictive-eta
## Istruzioni
Gerarchia tratta×fascia×giorno→tratta→stima iniziale; quantili ponderati sul recente; anomalie escluse (MAD). Distinguere appreso vs stima iniziale. ML locale solo se batte il modello statistico nei test.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
eta.js

## Verifica
tests/v31.test.mjs, tests/simulate-eta.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
