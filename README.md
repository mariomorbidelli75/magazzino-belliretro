# Magazzino Belli Retrò

App web per gestire il magazzino di Belli Retrò: oggetti, foto, prezzi, piattaforme, vendite e cruscotto.
Funziona da computer e da telefono e si può aggiungere alla schermata Home come un'app.

- **Sito:** GitHub Pages (gratis)
- **Dati, foto e login:** Supabase (piano gratuito)
- **Generazione annunci con l'AI:** funzione Supabase `ai`, che usa la tua chiave API Anthropic (paghi solo quello che usi)

## File

| File | A cosa serve |
|---|---|
| `index.html` | l'app |
| `shim.js` | collega l'app a Supabase: login, database, foto, AI, dettatura |
| `config.js` | indirizzo e chiave pubblica del tuo progetto Supabase |
| `supabase.min.js` | libreria Supabase (versione 2.45.4) |
| `supabase/schema.sql` | tabelle e regole di sicurezza del database |
| `supabase/functions/ai/index.ts` | funzione che chiama Claude per scrivere gli annunci |

## Messa online su GitHub Pages

1. Su github.com crea un nuovo repository, per esempio `magazzino-belliretro`.
2. Premi **Add file → Upload files** e trascina **tutti i file di questa cartella**, cartella `supabase` compresa. Poi premi **Commit changes**.
3. Vai in **Settings → Pages**. In "Branch" scegli `main` e la cartella `/ (root)`, poi premi **Save**.
4. Dopo un minuto l'app è online su `https://<tuo-utente>.github.io/magazzino-belliretro/`.

## Chiave AI (una volta sola)

1. Su console.anthropic.com crea una chiave API.
2. In Supabase apri **Edge Functions → Secrets** e aggiungi il segreto `ANTHROPIC_API_KEY` con quella chiave.
3. Se vuoi un modello diverso, aggiungi anche `ANTHROPIC_MODEL`.

La chiave resta su Supabase e non arriva mai nel browser.

## Etichette QR

Nell'app online il QR di ogni etichetta contiene il link alla scheda: lo inquadri con la fotocamera del telefono e si apre direttamente l'oggetto (dopo il login). Funziona anche il pulsante **📷 Scansiona QR** dentro l'app.
