---
name: lts-mathematical-optimization
description: Formulazioni esatte/MILP e benchmark indipendenti su piccoli scenari. Caricare solo per questo ambito.
---
# lts-mathematical-optimization
## Istruzioni
Riferimento esatto per n≤8 viaggi (enumerazione) in tests/exact.mjs; HiGHS/OR-Tools non integrati: valutarli solo come benchmark offline, mai come dipendenza runtime senza verifica di licenza e dimensioni. Nessun servizio cloud.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
docs/V3.1-RESOCONTO.md

## Verifica
tests/exact.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
