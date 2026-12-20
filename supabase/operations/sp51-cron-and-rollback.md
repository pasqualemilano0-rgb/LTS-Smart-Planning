# Operazioni separate V5.1

La migrazione crea il flag privato con valore false. L’installazione di pg_cron, la registrazione del job, l’abilitazione del pilot e la pubblicazione della PWA sono operazioni separate.

## Registrazione dopo autorizzazione

Verificare il supporto effettivo del runtime Cron per il ruolo PostgreSQL passwordless `sp51_runner`. Lo script [sp51-register-inactive.sql](sp51-register-inactive.sql) registra il job inattivo senza installare estensioni. Usare un operatore autorizzato al provisioning e confermare `cron.job.username`. Il percorso di installazione dipende dalla configurazione effettiva di pg_cron. Interrompere il collaudo se il ruolo dedicato non è utilizzabile o se il suo isolamento non è dimostrato.

- Nome `smart-planning-v51`, frequenza `*/15 * * * *` UTC.
- Comando `SELECT sp51.run()`. Il ruolo imposta isolamento `REPEATABLE READ`, timeout statement di 30 s e timeout lock di 2 s. Verificare che il runtime Cron li erediti.
- Testare prima il comando con flag disabilitato. Verificare che non scriva esiti o proiezioni.
- Con autorizzazione al pilota, impostare `sp51.control.enabled` a true come operatore autorizzato e osservare esiti, tempi, memoria ed egress. Verificare anche la potatura separata dei soli log gestiti Cron di questo job e il budget delle copie di backup.
- Il ruolo del job invoca esclusivamente la funzione del job. Usare l’identità con MFA per la lettura applicativa. Nella stessa sessione browser, attivare «Usa lettore cloud» in Collegamento LTS per passare alla nuova sorgente.

## Stop e ripristino

Disabilitare il flag, sospendere il job e revocare EXECUTE a `sp51_runner` su `sp51.run()`. Verificare la conclusione delle transazioni in corso. Il lettore riconosce il flag spento e scarta la copia cloud in memoria. L’operatore può tornare alla modalità browser con «Torna al lettore diretto». Dati e tabelle private rimangono disponibili per verifica e ripristino autorizzati.

Per disinstallare dopo export e autorizzazione esplicita, rimuovere prima il job e la RPC pubblica, poi le policy e i grant aggiunti sulle sorgenti, lo schema privato e infine i ruoli dedicati. Verificare ogni dipendenza prima della rimozione. Il rollback ordinario conserva gli oggetti per consentire l’analisi.

[Architettura e budget](../../docs/V5.1-PERMANENT-CLOUD-SYNC.md)

## Rimozione completa e log Cron
Dopo `cron.unschedule('smart-planning-v51')`, export e autorizzazione: [sp51-uninstall.sql](sp51-uninstall.sql). Potatura dei log Cron del job: [sp51-prune-cron-log.sql](sp51-prune-cron-log.sql). Prova su PostgreSQL reale: `tests/cloud51-realpg.mjs`.
