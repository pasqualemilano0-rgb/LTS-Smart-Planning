---
name: lts-smart-optimizer
description: Selezione e confronto delle strategie di assegnazione (greedy+ricerca locale, ALNS, rolling horizon) in optimizer.js. Caricare solo per questo ambito.
---
# lts-smart-optimizer
## Istruzioni
Usa runStrategies: stessi dati e semi per tutte le strategie; scegli per punteggio misurato, mai per preferenza. Ogni piano passa da planTrips/evaluate e dal verificatore indipendente. Metriche: non assegnati, vuoto, attese, CV guadagni, ore, puntualità, ms.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
docs/V3.0-RESOCONTO.md; optimizer.js

## Verifica
tests/v30.test.mjs, tests/simulate-v30.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
