# Kit offline per evidenze operative e replay in ombra

**Non è una modifica a LTS Registro Viaggi o alle dashboard.**
I modelli sono vuoti, da compilare soltanto con evidenze operative
autorizzate, pseudonimizzate e già verificate. Non inserire nomi, email,
targhe, container, credenziali, indirizzi, note o coordinate. Gli alias
devono essere stabili e univoci nel lotto, non derivati da nomi.
Non inviare o committare i dati operativi su GitHub.

## File

- `manifest-vuoto.json`: periodo, coorte alias, fonte ed estrazione
  esplicita, numero atteso di autisti; universo completo solo con evidenza
  e conteggio di *tutte* le richieste, non solo viaggi completati.
  Il modello con estrattoIl null non è ancora valido.
- `osservazioni-vuoto.csv`: CSV separato da punto e virgola, mantenere
  intestazione; una riga per richiesta, incluse non assegnate o annullate
  se note. Lasciare un campo ignoto vuoto; zero solo se osservato.
- `piano-vuoto.json`: copiare per A e B, usare la stessa coorte e
  identità richieste, idPiano distinti e generatoIl esplicito, conservare
  l'istantanea prima dell'esecuzione.

## Significato dei campi

| Campo | Tipo e interpretazione |
|---|---|
| idViaggio, autista | Alias ASCII stabili (es. V001, D01), autista nullo se non assegnato |
| data | Giorno dell'appuntamento in Europe/Rome, YYYY-MM-DD |
| esito | completato, non_completato, annullato, non_assegnato |
| ritiroPrevisto | Istante dell'appuntamento ISO 8601 con offset o Z |
| ritiroEffettivo | Istante effettivo osservato del ritiro, non timestamp di registrazione |
| fineEffettiva | Fine effettivamente osservata del viaggio |
| minutiVuoto | Guida a vuoto prima del ritiro, minuti interi osservati |
| minutiCarico | Guida carico dal ritiro alla fine, minuti interi |
| minutiAttesa | Attesa dal ritiro alla fine, disgiunta da servizio e guida |
| minutiServizio | Servizio dal ritiro alla fine, disgiunto da altri tempi |
| compensoCents | Importo operativo registrato/attribuito, centesimi interi, non stipendio |
| fonte, rilevatoIl, verificato | Riferimento minimo all'evidenza, istante della verifica, booleano true se verificato |

Le durate disgiunte dopo il ritiro non possono superare l'intervallo
effettivo (tolleranza di arrotondamento 3 min). Gli orari con offset
esplicito possono attraversare mezzanotte; la data d'appuntamento viene
confrontata in Europe/Rome. La verifica deve essere successiva
all'evento, non dopo l'estrazione dichiarata.

Esempio formato orario: `2026-11-02T08:15:00+01:00`.
Non compilare con createdAt, updatedAt o con le sole transizioni
"in viaggio"/"completato": non documentano ritiro/attesa/guida separata.
La memoria delle percorrenze inserite manualmente è una fonte di stima
da distinguere dalle osservazioni verificate.

Per ogni riga di piano, schema:

```json
{
  "idViaggio": "V001",
  "autista": "D01",
  "data": "2026-11-02",
  "ritiroPrevisto": "2026-11-02T08:00:00+01:00",
  "inizioPrevisto": "2026-11-02T08:00:00+01:00",
  "finePrevista": "2026-11-02T10:00:00+01:00",
  "minutiVuotoPrevisti": 20,
  "compensoPrevistoCents": 2000
}
```

Dati illustrativi; le righe non assegnate devono avere autista, inizio,
fine, vuoto e compenso previsti null. L'appuntamento rimane esplicito.
Non ricostruire oggi una previsione e datarla al passato.

## Audit

Da un checkout locale, senza connessione alla produzione:

```sh
node scripts/ombra66.mjs --manifest manifest.json --osservazioni osservazioni.csv
node scripts/ombra66.mjs --manifest manifest.json --osservazioni osservazioni.csv --piano-a piano-a.json --piano-b piano-b.json --tolleranza 15
```

Sostituire 15 con la tolleranza effettivamente dichiarata.
Il comando stampa solo aggregati e non scrive file. Il confronto comune
non assume che un diverso autista avrebbe ottenuto lo stesso risultato.
Una misura manca se non osservata su entrambi i piani e l'evento reale.
Nessuno stato rappresenta automaticamente un GO di rilascio.

Per il solo esempio sintetico riproducibile:
`node tests/genera-ombra66.mjs <directory-locale>`.
