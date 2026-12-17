---
name: lts-toll-intelligence
description: Pedaggi. Caricare solo per questo ambito.
---
# lts-toll-intelligence
## Istruzioni
Valore per tratta inserito o appreso; mai inventato; differenza tra itinerari solo se entrambi noti.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
truck.js

## Verifica
tests/v31.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
