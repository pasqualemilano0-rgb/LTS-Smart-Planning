---
name: lts-route-risk
description: Rischio ritardo e mancata partenza. Caricare solo per questo ambito.
---
# lts-route-risk
## Istruzioni
Margine = cut-off − (partenza + ETA prudenziale + servizio). Segnalare restrizioni non verificabili.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
eta.js cutoffPlan, vessels.js departureRisk

## Verifica
tests/v31.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
