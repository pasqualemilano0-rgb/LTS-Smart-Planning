---
name: lts-dynamic-replanning
description: Ricalcolo su eventi (ritardi, guasti, indisponibilità, variazioni). Caricare solo per questo ambito.
---
# lts-dynamic-replanning
## Istruzioni
replan() in optimizer.js: assegnazioni approvate bloccate come locks; propone alternative senza applicarle.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
optimizer.js replan

## Verifica
tests/v31.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
