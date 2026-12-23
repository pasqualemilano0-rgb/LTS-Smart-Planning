-- Rollback V6.9 schema 4 → 3: rimuove solo le aggiunte; viaggi, assegnazioni, osservazioni, backup e revisioni restano intatti (anche quelli dello spazio condiviso, non più raggiungibili dal Worker V6.8).

DROP INDEX IF EXISTS viaggi_container_s;

DROP TABLE IF EXISTS vincoli;

DELETE FROM sessioni WHERE ruolo IS NOT NULL;

DROP TABLE IF EXISTS dispositivi;

DROP TABLE IF EXISTS ruoli;

ALTER TABLE sessioni DROP COLUMN ruolo;

DELETE FROM utenti WHERE id LIKE 'disp-%' AND NOT EXISTS (SELECT 1 FROM sessioni s WHERE s.utente_id = utenti.id);

UPDATE meta SET v = '3' WHERE k = 'schema' AND v = '4';
