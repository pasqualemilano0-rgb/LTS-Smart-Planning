---
name: lts-legal-compliance
description: Motore normativo (Reg. CE 561/2006, 2020/1054, D.Lgs. 234/2007). Caricare solo per questo ambito.
---
# lts-legal-compliance
## Istruzioni
Versionato (legal.js); fonti ufficiali EUR-Lex/Normattiva/MIT da verificare: stato 'non verificate'. Dati mancanti ⇒ conformità non verificabile ⇒ conferma bloccata. Soste/permanenze non classificate automaticamente come riposo.

## Vincoli comuni
Solo dati reali (nessun DEMO); LTS in sola lettura; nessun costo o servizio cloud nuovo; non dichiarare completo ciò che non è implementato e collaudato; le altre competenze LTS non vanno duplicate: rimandare alla skill pertinente.

## Fonti
https://eur-lex.europa.eu/eli/reg/2006/561/oj/ita

## Verifica
tests/engine.test.mjs. Dichiarare sempre lo stato reale (superato, fallito, non eseguito).
