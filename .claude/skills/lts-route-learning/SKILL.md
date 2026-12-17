---
name: lts-route-learning
description: Registrazione tratte reali nella memoria. Caricare solo per questo ambito.
---
# lts-route-learning
## Istruzioni
Campi opzionali, nessun dato inventato; tempo di percorrenza ≠ guida ≠ soste ≠ permanenze. Origine 'reale' soltanto.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
memory.js registerRoute

## Verifica
tests/v31.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
