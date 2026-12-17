---
name: lts-fuel-optimization
description: Consumi e costo carburante. Caricare solo per questo ambito.
---
# lts-fuel-optimization
## Istruzioni
routeCost(): calcola solo con km e parametri inseriti; altrimenti null. Costi aziendali ≠ compensi autisti.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
truck.js

## Verifica
tests/v31.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
