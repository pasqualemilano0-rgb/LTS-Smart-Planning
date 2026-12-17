---
name: lts-port-intelligence
description: Anagrafica porti/terminal, orari e apprendimento tempi terminal. Caricare solo per questo ambito.
---
# lts-port-intelligence
## Istruzioni
terminals.js (isOpen, festivi) e memoria 'terminale'. Distinguere apertura terminal da finestra di accettazione nave. Dati mancanti = non verificabili.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
terminals.js, memory.js termStats

## Verifica
tests/v21.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
