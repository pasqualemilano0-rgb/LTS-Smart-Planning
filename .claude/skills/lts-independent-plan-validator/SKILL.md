---
name: lts-independent-plan-validator
description: Verifica indipendente dei piani. Caricare solo per questo ambito.
---
# lts-independent-plan-validator
## Istruzioni
tests/verify.mjs e verify3.mjs ricalcolano i vincoli dai segmenti senza riusare evaluate; ogni simulazione li esegue su ogni strategia.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
tests/verify3.mjs

## Verifica
node --test; tests/simulate-v30.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
