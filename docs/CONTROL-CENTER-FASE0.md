# LTS Control Center — Fase 0 e anteprima isolata (PR #28)

Specifica: `CONTROL-CENTER-FUNCTIONAL-PARITY.md`. Inventario eseguibile, verificato dai test: `control-center/inventario.json`.
Baseline: Registro Viaggi `4ae6ef2bb09c669f129f5d18a26e7b31a7d3d270`, Smart Planning V6.8.0 `0b7fd74`.

## Come funziona

- **LTS Admin non è riscritto né copiato.** L'anteprima scarica il codice pubblico del Registro al commit fissato, ne verifica l'impronta SHA-256 (`registro-manifest.json`, 81 file) e lo monta nella stessa pagina: stesse API, stesse regole, stessa sessione. Se un'impronta non coincide, l'anteprima non parte.
- **Smart Planning** è incorporato nella stessa origine, senza credenziali. Il suo collegamento LTS è escluso dal portale.
- **Isolamento:** solo `127.0.0.1`/`localhost`, `connect-src 'self'`, Edge Functions sostituite da un backend simulato con dati sintetici. `control-center/` non è copiato da `pages.yml` e non è nel service worker.

```bash
node scripts/cc-preview.mjs        # http://127.0.0.1:8628/LTS-Smart-Planning/control-center/
node --test tests/cc28*.test.mjs
```

Le credenziali dimostrative compaiono all'avvio; non valgono altrove. Serve la rete verso GitHub al primo avvio, oppure `LTS_REGISTRO_DIR` con una copia locale.

## Contratti, ruoli e MFA verificati nel codice

| Tema | Stato attuale | Conseguenza |
| --- | --- | --- |
| Ruoli server | Solo `admin` e `driver` | Programmatore e operatore sono **navigazione proposta**, non autorizzazione |
| MFA | `aal2` richiesta da ogni funzione amministrativa (428) | Nessuna lettura prima della verifica: provato |
| Origine | Le funzioni ammettono le origini attuali | Un portale su altra origine richiede allowlist autorizzata |
| Salvataggio viaggio | `expectedRevision`, 409 in conflitto, audit | Riusato senza modifiche |
| Audit | Data, azione, motivo, revisioni; **non** autore individuale né campi | Campi e valori precedenti noti solo per le correzioni della sessione |
| Nota privata | Rimossa dal server | Mai mostrata; conservata al salvataggio |
| Booking | Non esiste nel Registro | La ricerca unica lo trova nel programma di Smart Planning |
| Centro installazioni | Disattivato nella configurazione reale | Nessuna parità dimostrabile |
| Sessione Planning | Separata | Unificazione da autorizzare |

Il backend simulato riproduce i contratti ricavati dal codice del Registro; per `lts-company-report`, il cui sorgente server non è nel repository, il contratto è ricavato dal client. Il simulatore non dimostra il comportamento del server reale.

## Cinque potenziamenti (`modifica-assistita.mjs`)

Non salvano nulla: scrive solo l'editor originale.

1. **Ricerca universale** su 12 mesi; container ripetuti segnalati, nessuna apertura automatica.
2. **Anomalia → viaggio esatto** per autista e ID; filtri conservati; «risolta» solo se assente da una nuova lettura.
3. **Prima/dopo** con le funzioni di calcolo del Registro; la tariffa storica resta invariata finché non viene applicata.
4. **Storico** dall'audit; il ripristino compila l'editor come nuova correzione e si ferma se il viaggio è cambiato.
5. **Acquisizione:** Registro verde solo se il viaggio riletto coincide; una revisione successiva che lo ha cambiato è un conflitto «Da verificare»; Planning e Intelligence «In attesa» finché #26/#27 non confermano.

## Sicurezza della sessione e giornata

- **Uscita, revoca, blocco:** l'istanza di Planning e le letture in corso sono eliminate. Le bozze (nuovo viaggio, modifica viaggio) restano nell'archivio del loro autore. Gli archivi sono separati per utente ma non cifrati: chi controlla il dispositivo può leggerli.
- **Seconda copia della sessione:** il Registro importa `account-access.mjs` con e senza versione, quindi in due istanze; il portale chiude anche la seconda, che altrimenti userebbe il token dell'utente uscito.
- **Ruoli demo:** archivio dimostrativo separato, nessun permesso server. Un solo amministratore gestisce tutto.
- **Coda:** urgente (blocca domani), oggi, ufficio. Se una fonte manca, la coda è dichiarata parziale.
- **Foglio piazzale:** nasce dal piano approvato; viaggi modificati o riassegnati dopo la conferma restano fuori e sono contati. AGGANCIA = «Pronto su rimorchio» confermato per quel viaggio; CARICA = a terra; ATTENDI = in scarico, non arrivato o senza numero; RIENTRO = container che arriva al piazzale. «Domani» è il giorno di calendario successivo.
- **Limite di Planning:** completare un viaggio può revocare l'approvazione; in quel caso il foglio richiede una nuova conferma.

## Prima dell'integrazione

- Ruoli `programmatore` e `operatore` sul server, con permessi per azione.
- Origine del portale e sessione unica con Planning.
- #26 e #27 collaudate e integrate.
- Letture reali con account di prova e MFA reale, poi confronto con l'Admin attuale, compresi PDF/Excel.
- Dispositivi fisici, Safari iOS, PWA e Android.
- Decidere come distribuire il codice Admin: qui è caricato da un commit fissato solo per l'anteprima.

**Ritorno indietro:** chiudere la PR. Nessun file delle app attuali è modificato, salvo `.gitignore`.
