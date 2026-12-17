---
name: lts-pwa-reliability
description: PWA: installabilità, offline, aggiornamento service worker. Caricare solo per questo ambito.
---
# lts-pwa-reliability
## Istruzioni
Aggiornare FILES e cache name in sw.js a ogni modulo; verificare offline e persistenza IndexedDB.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
sw.js, manifest.json

## Verifica
e2e offline (Playwright). Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
