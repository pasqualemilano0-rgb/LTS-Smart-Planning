---
name: lts-simulation-engine
description: Simulazioni comparative. Caricare solo per questo ambito.
---
# lts-simulation-engine
## Istruzioni
Solo ambiente di test (tests/sim); stessi semi per tutti gli algoritmi; addestramento≠validazione; mai presentare risultati come prestazioni operative; memoria reale mai contaminata.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
tests/sim

## Verifica
tests/simulate-*.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
