---
name: lts-drop-and-hook
description: Drop & Hook, Drop & Pick e Street Turn. Caricare solo per questo ambito.
---
# lts-drop-and-hook
## Istruzioni
Cliente DH (De Matteis, Prior, configurabili): servizio=serviceSgancio, nessun scarico diretto, una sola trasferta, navetta non cumulabile nel giorno. Street Turn solo con autorizzazione della compagnia sul container (con riferimento).

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
engine.js legs(); optimizer.js streetTurns

## Verifica
tests/v30.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
