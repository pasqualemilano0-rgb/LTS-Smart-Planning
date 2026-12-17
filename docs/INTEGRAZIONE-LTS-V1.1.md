# LTS Smart Planning V1.1 — Piano di integrazione con LTS Registro Viaggi

Analisi in **sola lettura** dei repository `LTS` (privato) e `LTS-Registro-Viaggi` (pubblico). Nessuna modifica a Supabase, Cloudflare, repository LTS o Booking TFG V23. Il repository di Smart Planning non contiene credenziali, token, chiavi, ID di progetto né dati aziendali: gli endpoint si incollano a runtime e restano in memoria.

## 1. Architettura LTS rilevata
- Database Supabase con RLS **deny-by-default**: le tabelle `lts_*` hanno RLS attiva e privilegi revocati a `anon`/`authenticated`; solo `service_role` (Edge Functions) le legge. Il browser non interroga mai le tabelle.
- Autorizzazione per funzione: Bearer dell'utente → ruolo `admin` abilitato in `lts_account_access` → sessione non revocata → **Authenticator (TOTP) verificato** (428 se manca).
- CORS: `Origin` esatto `https://pasqualemilano0-rgb.github.io` (stesso host di Smart Planning: nessuna modifica server necessaria).
- Regole economiche (`progetto-web-completo/shared/domain.mjs`): importi in centesimi; viaggio = tariffa (cliente+località) + seconda presa + extra (`SERVICES`); **SABATO TRASFERTA una sola volta per data e autista**; tariffa mancante ⇒ `missingTariff`, mai stimata; snapshot storici immutabili.

## 2. API riutilizzabili (tutte POST JSON, Bearer admin+TOTP)
| Funzione | Azione | Restituisce | Uso |
|---|---|---|---|
| `lts-phone-auth` | `login`, `mfa-verify`, `session`, `logout` | token admin | accesso |
| `lts-company-tariffs` | `list` | tariffe `{client,city,cents}` + extra `{serviceKey,cents}` | valore viaggio, navetta |
| `lts-company-report` | `overview`, `insights` | per autista: viaggi, giorni, totale €, tariffe mancanti; serie giornaliera; viaggi del mese | storico e compensi |
| `lts-admin-records` | `list`, `read` | elenco autisti (stato); archivio per autista (clienti con indirizzo, viaggi) | clienti, indirizzi, autisti |
| JSON pubblici `porti/data/*.json` | GET | navi, compagnie, aperture/chiusure, depositi esterni | porti, terminal, compagnie |

Escluse dal client (lista bianca in `lts-client.mjs`): `mutate`, `save`, `extra-save`, `write`, push, buste paga, documenti, mappe.

## 3. Dati disponibili → uso in Smart Planning
| Richiesta | Disponibile | Note |
|---|---|---|
| Clienti, indirizzi, destinazioni | **Sì** (archivi autisti) | `read` restituisce l'archivio intero; il client scarta telefono, P.IVA, note, contenitori |
| Compagnie marittime | **Parziale** | solo dai dati porto (Conateco); non per singolo viaggio LTS |
| Autisti | **Sì** (nome, stato attivo) | telefono scartato |
| Tariffe, trasferte | **Sì** | valore viaggio = tariffa LTS (+extra); mancante ⇒ "tariffa mancante" |
| Compensi giornalieri/mensili | **Sì** (aggregati) | €/giorno per autista dal report |
| Porti, terminal, depositi | **Sì** | Napoli (Conateco, TFG), Salerno (SCT); depositi esterni da Conateco |

## 4. Dati mancanti (non inventati)
Percorrenze/km/minuti tra luoghi · formato container per viaggio (LTS ha solo il numero) · compagnia per viaggio · orario del viaggio (LTS ha solo la data) · disponibilità/turni autisti · tempi di attesa · **navetta** (non esiste in LTS; unico analogo "una volta al giorno": SABATO TRASFERTA, mappabile solo se il titolare conferma) · compatibilità mezzo/compagnia · viaggi futuri/ordini · note clienti operative (le note viaggio personali sono per scelta nascoste all'amministratore).

## 5. Regole del motore riutilizzate senza duplicazione
Gli importi arrivano dalle API LTS; Smart Planning replica solo la normalizzazione della chiave tariffa (`normKey` = `normalizeText`), coperta da test. L'indennità giornaliera unica è modellata dal meccanismo "navetta una volta al giorno". Il motore bilancia ora **guadagno, guida a vuoto, attese e ore di impegno** (pesi configurabili).

## 6. Sicurezza e isolamento
- Modalità **DEMO** e **LTS** separate: stato LTS solo in memoria (`save()` disattivato), mai in `localStorage`, token solo in memoria, logout alla chiusura.
- Lista bianca: HTTPS, host `*.supabase.co`, percorso `/functions/v1/lts-*`, azioni di sola lettura. CSP: `connect-src` limitato a supabase.co e al Pages pubblico.
- Test: nessuna scrittura, nessun accesso a chiavi di sessione LTS, nessun `service_role` nel codice.
- **Rischio da decidere**: Smart Planning e LTS condividono l'origine `github.io` (storage e IndexedDB condivisi per origine). Mitigazione attuale: il codice non legge chiavi altrui (test) e l'import usa un login separato. Soluzione strutturale gratuita: pubblicare Smart Planning su un'origine distinta (altro account/organizzazione GitHub gratuito) — richiede decisione e ampliamento di `ORIGIN` nelle funzioni.

## 7. Fattibilità sull'infrastruttura gratuita
Nessuna nuova funzione, tabella o servizio: si riusano 4 endpoint esistenti (circa 30 chiamate per un import con 25 autisti, a richiesta dell'amministratore). Costo aggiuntivo: nessuno. Limite: `read` per autista trasferisce l'archivio completo; con 25 autisti è accettabile, non scala.

## 8. Piano
1. **V1.1 (fatto, locale)**: client e adapter in sola lettura, modalità DEMO/LTS, valore da tariffa LTS, attese nell'obiettivo, test e simulazioni.
2. **V1.2 (richiede autorizzazione)**: funzione dedicata `lts-planning-read` (solo `SELECT`, admin+TOTP, proiezione minima: sedi, tariffe, autisti, aggregati; niente telefono/P.IVA/note) per sostituire `lts-admin-records read`; migrazione eventuale solo di una vista a privilegi `service_role`.
3. **V1.3**: archivio locale dei dati per-autista: formati, compagnie ammesse, turni e disponibilità; percorrenze da fonte approvata (matrice inserita dal titolare o servizio mappe già autorizzato).
4. **V1.4**: orari/ordini viaggio da fonte da definire (Booking/ordini) — fuori ambito finché non autorizzato.

## 9. Autorizzazioni necessarie
1. Uso di un account **amministratore con TOTP** da Smart Planning (oggi sono disponibili solo ai flussi LTS).
2. Decisione sull'**origine** (stessa `github.io` o separata) e, se separata, estensione `ORIGIN` delle funzioni.
3. Autorizzazione a creare/distribuire `lts-planning-read` (V1.2) su Supabase di produzione.
4. Conferma di business: valore **navetta** (SABATO TRASFERTA sì/no), obiettivi 35 €/980 € per autista, fonte di percorrenze, formati/compagnie per mezzo, disponibilità autisti.
5. Conferma che i JSON pubblici dei porti possano essere usati come fonte.
