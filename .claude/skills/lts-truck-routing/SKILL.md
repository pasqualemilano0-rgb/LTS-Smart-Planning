---
name: lts-truck-routing
description: Profilo veicolo e restrizioni mezzi pesanti per tratta (truck.js). Caricare solo per questo ambito.
---
# lts-truck-routing
## Istruzioni
Nessun routing stradale in-app: le restrizioni sono registrate dall'amministratore; senza dati la conformità è 'non verificabile'. Non usare percorsi auto né ritenere sicuro un percorso solo perché già fatto.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
truck.js

## Verifica
tests/v31.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
