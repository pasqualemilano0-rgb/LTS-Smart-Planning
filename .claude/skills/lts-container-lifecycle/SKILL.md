---
name: lts-container-lifecycle
description: Stati, validazione ISO 6346, storico e scadenze dei container. Caricare solo per questo ambito.
---
# lts-container-lifecycle
## Istruzioni
15 stati con transizioni controllate (containers.js). La penale non viene mai stimata. Nessun ritiro basato su disponibilità presunta.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
ISO 6346; containers.js

## Verifica
tests/v24.test.mjs, tests/v30.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
