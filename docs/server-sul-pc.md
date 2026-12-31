# Il server di Qamille sul proprio PC

Il server Qamille calcola gli embedding, estrae il testo dei documenti e
trascrive le registrazioni. L'app ordina i risultati e conserva gli indici
sul dispositivo. Chi vuole tutto sul suo computer usa il server in Docker, con l'immagine pubblica già pronta. Senza server l'app resta un client di posta completo, con la ricerca per parole.

## 1. Docker Desktop su Windows

Installa Docker Desktop con il motore WSL2 (Windows 10 o 11, virtualizzazione attiva nel BIOS). Verifica con `docker version` e `docker compose version`.

## 2. Quanta memoria dare a Docker

Di base WSL2 prende al più metà della RAM del PC. Per cambiare il limite crea `%UserProfile%\.wslconfig`:

```
[wsl2]
memory=12GB
```

Poi esegui `wsl --shutdown` e riapri Docker Desktop. Le stime per il server
sul PC dipendono dai componenti attivi.

| Componente | Memoria indicativa |
| --- | --- |
| Embedding con il motore incluso | 2 GB. Per un altro servizio verifica i requisiti del suo modello. |
| Whisper | Da 1 GB per il modello piccolo a 4 GB per il grande. |
| Assistente interno `llm-piccolo` | 6,9 GB di RAM e 5,4 GB di disco |
| Assistente interno `llm-medio` | 11,6 GB di RAM |
| Assistente interno `llm-grande` | 19,3 GB di RAM |

Per l'assistente le stime usano il contesto predefinito di 8192 token e una
richiesta alla volta. Somma le funzioni che usi e lascia memoria a Windows.
Con `llm-piccolo`, il motore di ricerca incluso e Whisper piccolo, `memory=12GB`
basta di norma. Se manca memoria il server restituisce 503. Il parametro
`mem_limit` del compose limita la memoria del solo server.

## 3. La chiave amministratore

In `server/` copia `.env.local.example` in `.env` e scrivi dopo `QAMILLE_ADMIN_KEY=` una chiave lunga e non ripetitiva (il server rifiuta le chiavi brevi o ripetitive). Il file `.env` non si committa.

## 4. Avviare il server

Prima del primo avvio apri `compose.local.yaml` e sostituisci il digest dell'immagine: nel file è un segnaposto di soli zeri, con cui `up` fallisce. Quello vero è nelle note dell'[ultima release](https://github.com/acaprino/qamille-mail/releases), alla voce «Images».

```
docker compose -f compose.local.yaml up -d
```

## 5. Creare un utente

```
docker compose -f compose.local.yaml run --rm server user create <nome>
```

Il comando stampa la password provvisoria: l'app la chiede al primo accesso e ne fa scegliere una tua.

## 6. Dare al server ricerca, trascrizione e assistente

L'app mostra soltanto se queste tre funzioni sono attive. Come ottenerle si sceglie sul server, per ciascuna, in uno di questi modi:

- **Collegare un servizio compatibile con OpenAI** che hai già (Ollama, vLLM, faster-whisper, LocalAI…), con il modello che vuoi. In `http://127.0.0.1:8788/admin`, con la chiave amministratore, usa le sezioni «Embedding», «Trascrizione» e «Assistente»: indirizzo, nome del modello e, se serve, la chiave. Per ricerca e trascrizione il servizio deve stare su questo PC o nella tua rete. Dal container questo PC si raggiunge come `host.docker.internal`.
- **Installare un modello sul server**, dalla sezione «Modelli» della stessa pagina.
- **Lasciar fare al server**: con `QAMILLE_MODELS_AUTO_INSTALL=1` in `.env` scarica da sé, al primo avvio, un modello per la ricerca e uno per la trascrizione. L'assistente resta una scelta tua.

**Per la ricerca**, il server verifica il modello e comunica all'app le dimensioni
dei vettori e le modalità supportate. Se il servizio elabora solo testo, le immagini
restano escluse dalla ricerca visiva. I vincoli dei server precedenti sono nella
[guida amministrativa](../server/README.md#compatibilità-con-il-protocollo-v1).
Dopo un cambio di servizio controlla la [copertura degli indici](indicizzazione-completa.md).
La ricostruzione riguarda soltanto le rappresentazioni incompatibili. Il cambio del
modello di chat lascia validi gli embedding dei messaggi.

Per l'assistente interno scrivi in `.env` `QAMILLE_LLM_PROVIDER=builtin`, `QAMILLE_LLM_BUILTIN_MODEL=llm-piccolo` e `QAMILLE_LLM_ACCEPT_LICENSE=gemma` (accetti le condizioni del modello) e riavvia il server: scarica da solo `llm-piccolo` in background (circa 5,4 GB; finché non ha finito, l'assistente risponde «in preparazione», e i progressi si vedono nella pagina `/admin`). Se preferisci installarlo a mano, lascia `QAMILLE_LLM_ACCEPT_LICENSE` vuota e installa `llm-piccolo` dalla stessa pagina (sezione «Modelli», che mostra memoria e disco richiesti accanto a quelli liberi, e la licenza del modello con l'indirizzo delle sue condizioni: Gemma 4 è Apache-2.0) oppure con `docker compose -f compose.local.yaml exec server qamille-server model install llm-piccolo`. Solo l'amministratore installa i modelli; l'app non può farlo. Poi nell'app, in Impostazioni, Calcolo, «Che cosa fa il server» dice che cosa è attivo.

Se vuoi che le caselle di posta si ritrovino su ogni computer, genera una chiave una volta sola con `docker compose -f compose.local.yaml run --rm server sync keygen` e scrivila in `.env` come `QAMILLE_SYNC_KEY=...`: è la chiave con cui il server cifra le caselle salvate, e il backup di `server.db` da solo non basta a leggerle (conserva anche la chiave). Senza chiave la sincronizzazione è spenta.

## 7. Collegare l'app

Impostazioni, Calcolo, «Collegati a un server», indirizzo `http://127.0.0.1:8787`, username e password provvisoria (poi la tua). La pagina di consenso compare come per ogni server.

## 8. Aggiornare, fermare, cancellare

- Aggiornare: cambia il digest dell'immagine in `compose.local.yaml` con quello dell'ultima versione, poi `docker compose -f compose.local.yaml up -d`.
- Fermare: `docker compose -f compose.local.yaml down`.
- Cancellare anche i dati (utenti, modelli): `docker compose -f compose.local.yaml down -v`. Non si può annullare.

## 9. Podman

Podman con `podman compose` è un'alternativa compatibile: gli stessi file, gli stessi comandi con `podman` al posto di `docker`.

## 10. Perché 127.0.0.1 e non la rete

Il login in chiaro (senza TLS) vale solo dal computer stesso: le porte sono pubblicate su `127.0.0.1` e il server accetta il chiaro solo dal gateway della rete del compose. Per usarlo da altri computer serve un server con TLS (`server/compose.yaml`, con Caddy); non pubblicare mai le porte su `0.0.0.0`. `plaintext_from` è solo per una porta pubblicata su 127.0.0.1: non usarlo con una porta raggiungibile dalla rete.
