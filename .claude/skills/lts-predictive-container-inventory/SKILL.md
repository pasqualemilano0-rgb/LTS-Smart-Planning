---
name: lts-predictive-container-inventory
description: Inventario predittivo: disponibili oggi/domani, da ritirare, presso clienti, pronti ad aggancio. Caricare solo per questo ambito.
---
# lts-predictive-container-inventory
## Istruzioni
inventory() e availAdjust(): disponibilità confermata vs prevista; viaggi anticipati vengono spostati nella finestra o trattenuti.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
containers.js, optimizer.js

## Verifica
tests/v30.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
