-- LTS Smart Planning V6.1 — schema D1 (SQLite). Istruzioni separate da una riga vuota. Chiavi esterne e CHECK sempre attivi (D1 abilita foreign_keys).

CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS autisti (id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 64), rev INTEGER NOT NULL CHECK (rev >= 1), eliminato INTEGER NOT NULL DEFAULT 0 CHECK (eliminato IN (0, 1)), body TEXT NOT NULL CHECK (json_valid(body)));

CREATE TABLE IF NOT EXISTS strutture (id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 64), rev INTEGER NOT NULL CHECK (rev >= 1), eliminato INTEGER NOT NULL DEFAULT 0 CHECK (eliminato IN (0, 1)), body TEXT NOT NULL CHECK (json_valid(body)));

CREATE TABLE IF NOT EXISTS viaggi (uid TEXT PRIMARY KEY CHECK (length(uid) >= 8), id TEXT NOT NULL CHECK (length(id) BETWEEN 1 AND 64), sospeso INTEGER NOT NULL DEFAULT 0 CHECK (sospeso IN (0, 1)), rev INTEGER NOT NULL CHECK (rev >= 1), eliminato INTEGER NOT NULL DEFAULT 0 CHECK (eliminato IN (0, 1)), body TEXT NOT NULL CHECK (json_valid(body)));

CREATE UNIQUE INDEX IF NOT EXISTS viaggi_numero_vivo ON viaggi (id) WHERE eliminato = 0 AND sospeso = 0;

CREATE TABLE IF NOT EXISTS assegnazioni (viaggio_uid TEXT PRIMARY KEY REFERENCES viaggi (uid), autista_id TEXT NOT NULL REFERENCES autisti (id), rev INTEGER NOT NULL CHECK (rev >= 1), eliminato INTEGER NOT NULL DEFAULT 0 CHECK (eliminato IN (0, 1)), body TEXT NOT NULL CHECK (json_valid(body)));

CREATE TABLE IF NOT EXISTS osservazioni (id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 128), rev INTEGER NOT NULL DEFAULT 1 CHECK (rev = 1), eliminato INTEGER NOT NULL DEFAULT 0 CHECK (eliminato = 0), body TEXT NOT NULL CHECK (json_valid(body)));

CREATE TABLE IF NOT EXISTS config (id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 64), rev INTEGER NOT NULL CHECK (rev >= 1), eliminato INTEGER NOT NULL DEFAULT 0 CHECK (eliminato = 0), body TEXT NOT NULL CHECK (json_valid(body)));

CREATE TABLE IF NOT EXISTS lapidi (id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 3 AND 200), rev INTEGER NOT NULL DEFAULT 1 CHECK (rev >= 1), eliminato INTEGER NOT NULL DEFAULT 0 CHECK (eliminato = 0), body TEXT NOT NULL CHECK (json_valid(body)));

CREATE TABLE IF NOT EXISTS registro (seq INTEGER PRIMARY KEY AUTOINCREMENT, tabella TEXT NOT NULL, chiave TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS registro_chiave ON registro (tabella, chiave);

CREATE TABLE IF NOT EXISTS operazioni (opid TEXT PRIMARY KEY CHECK (length(opid) BETWEEN 8 AND 100), client TEXT NOT NULL, ts TEXT NOT NULL, esito TEXT NOT NULL CHECK (json_valid(esito)));

CREATE TABLE IF NOT EXISTS guardia (ok INTEGER NOT NULL CHECK (ok = 1));

CREATE TABLE IF NOT EXISTS backup (id INTEGER PRIMARY KEY AUTOINCREMENT, profilo TEXT NOT NULL, ts TEXT NOT NULL, motivo TEXT NOT NULL, sum TEXT NOT NULL, righe INTEGER NOT NULL, parti INTEGER NOT NULL, tipo TEXT NOT NULL DEFAULT 'completo' CHECK (tipo IN ('completo', 'incrementale')), base_id INTEGER REFERENCES backup (id) ON DELETE CASCADE, da_seq INTEGER NOT NULL DEFAULT 0, a_seq INTEGER NOT NULL DEFAULT 0, catena INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS backup_parti (backup_id INTEGER NOT NULL REFERENCES backup (id) ON DELETE CASCADE, n INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (backup_id, n));

CREATE TABLE IF NOT EXISTS utenti (id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64), nome TEXT NOT NULL DEFAULT '', profili TEXT NOT NULL CHECK (json_valid(profili)), attivo INTEGER NOT NULL DEFAULT 1 CHECK (attivo IN (0, 1)));

CREATE TABLE IF NOT EXISTS sessioni (hash TEXT PRIMARY KEY CHECK (length(hash) = 64), utente_id TEXT NOT NULL REFERENCES utenti (id), profilo TEXT NOT NULL, creata INTEGER NOT NULL, scade INTEGER NOT NULL, ultimo_uso INTEGER NOT NULL, lts_verificato INTEGER NOT NULL, revocata INTEGER NOT NULL DEFAULT 0 CHECK (revocata IN (0, 1)), ruolo TEXT CHECK (ruolo IS NULL OR ruolo IN ('admin', 'programmatore', 'piazzale')));

CREATE TABLE IF NOT EXISTS ruoli (spazio TEXT NOT NULL CHECK (length(spazio) BETWEEN 1 AND 40), utente_id TEXT NOT NULL REFERENCES utenti (id), ruolo TEXT NOT NULL CHECK (ruolo IN ('admin', 'programmatore', 'piazzale')), attivo INTEGER NOT NULL DEFAULT 1 CHECK (attivo IN (0, 1)), PRIMARY KEY (spazio, utente_id)) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS sessioni_utente ON sessioni (utente_id);

CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, utente_id TEXT NOT NULL, evento TEXT NOT NULL, dettaglio TEXT NOT NULL DEFAULT '');

CREATE TABLE IF NOT EXISTS ripristini (id INTEGER PRIMARY KEY AUTOINCREMENT, profilo TEXT NOT NULL, backup_id INTEGER NOT NULL, seq_inizio INTEGER NOT NULL, stato TEXT NOT NULL CHECK (stato IN ('staging', 'applicato', 'annullato')), totale INTEGER NOT NULL, fatti INTEGER NOT NULL DEFAULT 0, piano TEXT NOT NULL, creato TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS staging (rid INTEGER NOT NULL REFERENCES ripristini (id) ON DELETE CASCADE, tabella TEXT NOT NULL, chiave TEXT NOT NULL, eliminato INTEGER NOT NULL DEFAULT 0, sosp INTEGER NOT NULL DEFAULT 0, num TEXT, aut TEXT, body TEXT NOT NULL, PRIMARY KEY (rid, tabella, chiave)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS quota (giorno TEXT PRIMARY KEY, richieste INTEGER NOT NULL DEFAULT 0, righe_lette INTEGER NOT NULL DEFAULT 0, righe_scritte INTEGER NOT NULL DEFAULT 0);

CREATE TRIGGER IF NOT EXISTS assegnazione_su_viaggio_vivo BEFORE INSERT ON assegnazioni WHEN NEW.eliminato = 0 AND (SELECT eliminato FROM viaggi WHERE uid = NEW.viaggio_uid) = 1 BEGIN SELECT RAISE(ABORT, 'viaggio eliminato'); END;

CREATE TRIGGER IF NOT EXISTS assegnazione_su_autista_vivo BEFORE INSERT ON assegnazioni WHEN NEW.eliminato = 0 AND (SELECT eliminato FROM autisti WHERE id = NEW.autista_id) = 1 BEGIN SELECT RAISE(ABORT, 'autista eliminato'); END;

CREATE TRIGGER IF NOT EXISTS reg_autisti_i AFTER INSERT ON autisti BEGIN INSERT INTO registro (tabella, chiave) VALUES ('autisti', NEW.id); END;

CREATE TRIGGER IF NOT EXISTS reg_autisti_u AFTER UPDATE ON autisti BEGIN INSERT INTO registro (tabella, chiave) VALUES ('autisti', NEW.id); END;

CREATE TRIGGER IF NOT EXISTS reg_strutture_i AFTER INSERT ON strutture BEGIN INSERT INTO registro (tabella, chiave) VALUES ('strutture', NEW.id); END;

CREATE TRIGGER IF NOT EXISTS reg_strutture_u AFTER UPDATE ON strutture BEGIN INSERT INTO registro (tabella, chiave) VALUES ('strutture', NEW.id); END;

CREATE TRIGGER IF NOT EXISTS reg_viaggi_i AFTER INSERT ON viaggi BEGIN INSERT INTO registro (tabella, chiave) VALUES ('viaggi', NEW.uid); END;

CREATE TRIGGER IF NOT EXISTS reg_viaggi_u AFTER UPDATE ON viaggi BEGIN INSERT INTO registro (tabella, chiave) VALUES ('viaggi', NEW.uid); END;

CREATE TRIGGER IF NOT EXISTS reg_assegnazioni_i AFTER INSERT ON assegnazioni BEGIN INSERT INTO registro (tabella, chiave) VALUES ('assegnazioni', NEW.viaggio_uid); END;

CREATE TRIGGER IF NOT EXISTS reg_assegnazioni_u AFTER UPDATE ON assegnazioni BEGIN INSERT INTO registro (tabella, chiave) VALUES ('assegnazioni', NEW.viaggio_uid); END;

CREATE TRIGGER IF NOT EXISTS reg_osservazioni_i AFTER INSERT ON osservazioni BEGIN INSERT INTO registro (tabella, chiave) VALUES ('osservazioni', NEW.id); END;

CREATE TRIGGER IF NOT EXISTS reg_config_i AFTER INSERT ON config BEGIN INSERT INTO registro (tabella, chiave) VALUES ('config', NEW.id); END;

CREATE TRIGGER IF NOT EXISTS reg_config_u AFTER UPDATE ON config BEGIN INSERT INTO registro (tabella, chiave) VALUES ('config', NEW.id); END;

CREATE TRIGGER IF NOT EXISTS reg_lapidi_i AFTER INSERT ON lapidi BEGIN INSERT INTO registro (tabella, chiave) VALUES ('lapidi', NEW.id); END;

CREATE TRIGGER IF NOT EXISTS reg_lapidi_u AFTER UPDATE ON lapidi BEGIN INSERT INTO registro (tabella, chiave) VALUES ('lapidi', NEW.id); END;

INSERT OR IGNORE INTO meta (k, v) VALUES ('schema', '4');
