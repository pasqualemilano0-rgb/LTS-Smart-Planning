-- LTS Smart Planning V6.9 — D1 schema 3 → 4, solo aggiunte (dati esistenti intatti). Istruzioni separate da una riga vuota. Applicare solo con autorizzazione separata; rollback: 0004_v69_rollback.sql.

ALTER TABLE sessioni ADD COLUMN ruolo TEXT CHECK (ruolo IS NULL OR ruolo IN ('admin', 'programmatore', 'piazzale'));

CREATE TABLE IF NOT EXISTS ruoli (spazio TEXT NOT NULL CHECK (length(spazio) BETWEEN 1 AND 40), utente_id TEXT NOT NULL REFERENCES utenti (id), ruolo TEXT NOT NULL CHECK (ruolo IN ('admin', 'programmatore', 'piazzale')), attivo INTEGER NOT NULL DEFAULT 1 CHECK (attivo IN (0, 1)), PRIMARY KEY (spazio, utente_id)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS dispositivi (id TEXT PRIMARY KEY REFERENCES utenti (id), spazio TEXT NOT NULL, segreto TEXT NOT NULL UNIQUE CHECK (length(segreto) = 64), creato_da TEXT NOT NULL, creato TEXT NOT NULL) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS vincoli (ok INTEGER NOT NULL CHECK (ok = 1));

CREATE UNIQUE INDEX IF NOT EXISTS viaggi_container_s ON viaggi (substr(uid, 1, instr(uid, '|')), json_extract(body, '$.container')) WHERE eliminato = 0 AND uid LIKE 'S:%' AND json_extract(body, '$.container') IS NOT NULL AND json_extract(body, '$.container') <> '' AND COALESCE(json_extract(body, '$.esec'), '') <> 'completato';

UPDATE meta SET v = '4' WHERE k = 'schema' AND v = '3';
