---
name: lts-booking-intelligence
description: Booking→nave, accettazioni e cut-off. Caricare solo per questo ambito.
---
# lts-booking-intelligence
## Istruzioni
vessels.js: candidati per compagnia dalle righe Porti LTS (sola lettura); nessuna associazione automatica sul booking; stati confermato/stimato/ambiguo/non disponibile/non aggiornato. Non modificare la sezione Porti né Booking V23. Standard DCSA da studiare (non verificati in sessione).

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
vessels.js

## Verifica
tests/v30.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
