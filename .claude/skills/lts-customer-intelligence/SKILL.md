---
name: lts-customer-intelligence
description: Informazioni pubbliche sui clienti con fonte, data e attendibilità. Caricare solo per questo ambito.
---
# lts-customer-intelligence
## Istruzioni
Solo dati pubblici o inseriti; mai coordinate GPS di autisti. Schede in memoria tipo 'cliente'.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
app.js Customer Intelligence

## Verifica
tests/v2.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
