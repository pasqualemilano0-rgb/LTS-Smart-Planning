---
name: lts-traffic-intelligence
description: Traffico storico appreso per fascia/giorno. Caricare solo per questo ambito.
---
# lts-traffic-intelligence
## Istruzioni
Solo traffico storico dalle osservazioni; nessun traffico live senza fonte autorizzata (dichiararlo).

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
eta.js trafficProfile

## Verifica
tests/v31.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
