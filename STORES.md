# Mettere FUORI su Play Store e App Store

Tutto quello che è già pronto, e i pochi passi che restano da fare a te
(servono account e firme che solo il proprietario può avere).

## 1. Chi è il proprietario

- **Titolare unico:** Christian Guarrera — christianguarrera@gmail.com
- **Proprietà del codice, del marchio, del logo e dei testi:** vedi `LICENSE` e `NOTICE`.
  Tutti i diritti riservati, nessuna licenza agli utenti finali.
- **Nome dell'app:** FUORI
- **Identificativo Android:** `it.fuori.app`
- **Identificativo iOS (bundle id):** `it.fuori.app`
- **Sito e privacy:** `https://fuori.fuori-catania.workers.dev`
- **Pagina privacy (obbligatoria per entrambi gli store):**
  `https://fuori.fuori-catania.workers.dev/privacy`
- **Email di assistenza e privacy:** christianguarrera@gmail.com

Il copyright deve restare a nome di Christian Guarrera sia su Play Console
(scheda "Informazioni sullo sviluppatore") sia su App Store Connect
("Proprietario del conto"). Non usare un conto aziendale di terzi.

## 2. Quello che è già pronto nel progetto

| Cosa | Dove |
| --- | --- |
| App Android (Capacitor, WebView sul sito) | `android/` — `applicationId 'it.fuori.app'` |
| App iOS (Capacitor) | `ios/` — `PRODUCT_BUNDLE_IDENTIFIER = it.fuori.app` |
| Nome, icona, avvio | `capacitor.config.json`, `public/manifest.webmanifest` |
| Chiave di firma Android | `.apk-signing.env` e `.fuori.keystore` (non caricare mai) |
| Pagina privacy | `public/privacy.html` |
| Workflow che compila AAB e IPA | `.github/workflows/` (parte solo con un tag `v*`) |
| Icone store | `public/icons/fuori-app-512.png`, `fuori-app-maskable-512.png` |

## 3. Play Store — passi

1. **Conto sviluppatore Google Play** (25 USD una volta). Dati reali, nome
   Christian Guarrera. La verifica dell'identità richiede 1–3 giorni.
2. **Crea l'app** in Play Console: nome `FUORI`, lingua italiana, app gratuita,
   categoria "Eventi" o "Social".
3. **Scheda dello store** (testi pronti sotto) e **grafica**:
   - icona 512×512 PNG (già pronta);
   - grafica in evidenza 1024×500 PNG/JPG (da creare);
   - almeno 2 screenshot del telefono (consigliati 4–8), formato 1080×1920 o simile.
4. **App content** (obbligatorio):
   - Privacy policy: `https://fuori.fuori-catania.workers.dev/privacy`
   - Data safety: vedi la tabella del punto 5;
   - Content rating: compila il questionario (app sociale, contenuti generati dagli utenti);
   - Pubblico: **18+**;
   - Pubblicità: **no**;
   - Accesso all'app: nessuna restrizione per la revisione, oppure fornisci un account di prova.
5. **Compila l'AAB firmato** e caricalo in "Produzione" (prima in "Test interno"):

   ```bash
   cd android && ./gradlew bundleRelease
   ```

   L'AAB esce in `android/app/build/outputs/bundle/release/app-release.aab`.
   Se la compilazione la fa GitHub, crea un tag: `git tag v683 && git push origin v683`.
6. **Revisione**: 1–7 giorni. Controlla che l'app si apra senza schermata nera
   e che la posizione sia spiegata (è il permesso più controllato).

## 4. App Store — passi

1. **Apple Developer Program** (99 USD/anno). Serve un Mac o un runner macOS
   (il workflow GitHub lo fa) e un certificato di distribuzione.
2. **App Store Connect** → nuova app, bundle id `it.fuori.app`, nome `FUORI`,
   lingua principale italiano.
3. **Privacy**: "App Privacy" → dichiara:
   - Dati contatto (email, nome) — usati per il funzionamento dell'app;
   - Foto (foto del viso) — funzionamento dell'app;
   - Posizione precisa — funzionamento dell'app;
   - Contenuti dell'utente (eventi, messaggi);
   - Diagnostica (errori).
   Nessun dato usato per tracciamento pubblicitario.
4. **Screenshot**: 6,7" (1290×2796) e 6,5" (1242×2688), almeno 3 per misura.
5. **Note per la revisione**: spiega che l'app serve a creare e trovare eventi
   tra persone, che la posizione è opzionale e che la chat si apre solo dopo
   l'iscrizione all'evento.
6. **Attenzione alla regola 4.2** (app che è solo un sito dentro una WebView):
   nella nota di revisione elenca le funzioni native — notifiche push, fotocamera
   per la foto profilo, posizione, condivisione — e che l'app non è un semplice
   collegamento. Se la revisione la contesta, la strada è aggiungere una funzione
   nativa in più (per esempio la condivisione nativa degli eventi).
7. **Build**: `npx cap sync ios` e poi archivio da Xcode, oppure il workflow
   GitHub su tag `v*`.

## 5. Data safety — risposte pronte (Play)

| Dato | Raccolto | Condiviso | Scopo | Obbligatorio |
| --- | --- | --- | --- | --- |
| Nome | sì | no | funzionamento app | sì |
| Email | sì | no | account e accesso | sì |
| Età | sì | no | eventi con fascia d'età | sì |
| Foto | sì | visibile agli altri utenti dell'evento | profilo e verifica del viso | sì per creare/partecipare |
| Posizione precisa | sì, con permesso | no (solo se attivi la mappa condivisa) | eventi vicini | no |
| Messaggi in chat | sì | visibili ai partecipanti dell'evento | chat dell'evento | no |
| Diagnostica | sì | no | correggere errori | no |

Crittografia in transito: **sì**. Cancellazione dati: **sì**, su richiesta via email.

## 6. Testi pronti per la scheda

**Titolo (max 30):** `FUORI — eventi vicino a te`

**Descrizione breve (max 80):**
`Trova eventi e persone vere vicino a te, o crea il tuo in un minuto.`

**Descrizione lunga:**
> FUORI ti fa vedere cosa succede intorno a te: sport, musica, giochi, natura,
> serate e molto altro. Scegli un evento, leggi dove e quando, tocca
> «Partecipo» e conosci le persone che ci saranno.
>
> Non trovi niente che ti va? Creane uno tu: bastano un titolo, un posto e
> un'ora. Chi partecipa entra nella chat dell'evento per organizzarsi.
>
> - Eventi veri, con data, luogo e persone iscritte
> - Filtro per distanza e per categoria
> - Mappa degli eventi intorno a te
> - Preferiti, promemoria e avvisi
> - Profilo con foto verificata: meno profili falsi, più incontri veri
>
> FUORI è gratis, senza pubblicità. I tuoi dati restano tuoi.

## 7. Cose da non dimenticare

- **Non** caricare mai i file segreti (`.cf-token`, `.admin-key`,
  `.vapid-private.b64`, `.apk-signing.env`, `.fuori.keystore`, dump del database).
- Conserva `.fuori.keystore` e le sue password: senza, non puoi più aggiornare
  l'app Android.
- Controlla di avere il copyright a tuo nome nel profilo sviluppatore e nella
  pagina privacy.
- Dopo ogni release: `./build.sh`, deploy Cloudflare, `git push`, tag `v<versione>`.
