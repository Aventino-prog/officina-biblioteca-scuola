# Officina della Biblioteca · Scuola

Catalogo condiviso dei libri della scuola: **Sede**, **Succursale** e **Biblioteca di classe** (divisa per classi).
I dati sono salvati sul sito (Netlify): tutti i colleghi abilitati vedono gli stessi cataloghi, da qualsiasi computer.

## Contenuto della cartella
- `app/` — l'app (funziona solo aperta dal sito, non dal computer)
- `netlify/` — le funzioni del sito: pagina neutra, PIN, ricerca Google Books, archivio condiviso, copertine
- `netlify.toml`, `package.json` — configurazione per Netlify (non vanno modificati)

## Impostazioni da inserire su Netlify
Netlify › il sito › **Project configuration › Environment variables**

| Key | Value | Contains secret values |
|---|---|---|
| `PIN_ACCESSO` | il PIN comune della scuola (almeno 6 cifre) | no |
| `GOOGLE_BOOKS_KEY` | la chiave Google (AIza…), anche la stessa del sito di casa | sì |
| `COMBINAZIONE` | per esempio `Ctrl+Alt+Shift+` e una lettera | no |

Dopo aver cambiato una variabile: **Deploys › Trigger deploy › Deploy project**.

## Come si entra
- Computer: sulla pagina «Pagina non disponibile» premi la combinazione e scrivi il PIN.
- Telefono o tablet: tocca 5 volte l'angolo in basso a destra.
- «Questo è un mio computer» = resta aperto 30 giorni; altrimenti fino alla chiusura del browser.
- La prima volta, su ogni computer, l'app chiede il nome di chi la usa: comparirà accanto a prestiti e modifiche.
- Cambiare il PIN chiude l'accesso su tutti i computer abilitati.

## Da sapere
- In alto compare lo stato del salvataggio: «☁️ Salvato» quando tutto è sul sito.
- I libri eliminati vanno nel **cestino** (sezione «Excel e backup») e si recuperano per 30 giorni.
- Il **backup** scarica in un file tutti i cataloghi, con prestiti e copertine: conviene farlo ogni tanto.
- Il ripristino di un backup sostituisce i cataloghi **per tutti i colleghi**.

## Aggiornare l'app
Su GitHub: **Add file › Upload files**, trascina i file nuovi mantenendo le cartelle, poi **Commit changes**.
Netlify pubblica da solo. I cataloghi non vengono toccati dagli aggiornamenti.
