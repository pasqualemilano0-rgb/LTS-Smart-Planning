---
name: lts-data-security
description: Sicurezza e privacy dei dati. Caricare solo per questo ambito.
---
# lts-data-security
## Istruzioni
Nessuna credenziale/token/service_role nel repo; LTS solo in sola lettura con admin+TOTP; dati in RAM o IndexedDB locale; GPS minimizzato e cancellabile; nessuna modifica a LTS, Supabase, Cloudflare.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
CLAUDE.md LTS

## Verifica
tests/lts.test.mjs; scansione segreti. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
