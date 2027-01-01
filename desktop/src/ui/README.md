# L'interfaccia di Qamille: `src/ui` e `src/theme`

**Regola.** Qamille si basa solo su Sigrid (`acaprino/sigrid`). Ogni comportamento, primitiva, icona, carattere e
animazione viene da Sigrid, preso con `npm run sigrid:sync`, senza pin. Ciò che manca si chiede a Sigrid e non si scrive
qui. Dentro Sigrid ci sono Base UI e Ark, per scelta del proprietario scritta nel suo README: Qamille non ha dipendenze
dirette su nessuna libreria che Sigrid porta (`desktop/tests/only-sigrid.mjs`, ADR-0011 v4).

## Che cosa sta dove

- `src/ui/*.tsx` — gli adattatori: ognuno prende un componente di Sigrid e gli dà il nome, le props e le parole che
  l'app usa da sempre (`Button`, `Field`, `Select`, `Modal`, `SidePanel`, `Menu`, `Popover`, `Tooltip`, `Tabs`, `Switch`,
  `Checkbox`, `DateField`, `RecipientsInput`, `Toaster`, `NavList`, `Count`, `Icon`). Solo qui e in `src/theme` si importa
  `@acaprino/sigrid` (INV-009). I file dell'app importano `ui/<Nome>`.
- `src/ui/words.ts` — solo le parole del campo dei destinatari (un chip lì è una persona, non un'etichetta). Tutto il
  resto che i componenti di Sigrid dicono da soli viene da Sigrid, in italiano e in inglese (`WORDS_BY_LANGUAGE`, in
  `SigridRoot`, con il formato regionale della persona come `locale`): Qamille non traduce nulla del toolkit.
- `src/ui/icon-names.ts` — i nomi delle icone di Qamille sui significati di Sigrid (`ICON_MAP`). Il disegno è di Sigrid.
- `src/ui/DraftTabs.tsx` — le schede delle bozze aperte, sotto il compositore: `DocumentTabs` di Sigrid, unita al riquadro
  che le sta sopra (`edge="top"`, `surface="raised"`). La scheda della bozza aperta pende dal compositore come un pezzo
  solo; premuta di nuovo lo riduce (`onReselect`). Ogni scheda ha la matita delle bozze; la fascia c'è solo quando una
  bozza è aperta, allineata alla fine come il compositore, senza etichetta e senza `+` (un messaggio nuovo si apre
  da «Nuovo messaggio» nella barra del titolo).
- La finestra non ha una riga di stato in fondo: i tasti stanno sui controlli e nei loro suggerimenti, e una
  sincronizzazione non riuscita compare nella fascia di stato di `AppShell` (`status`) con «Riprova».
- `src/ui/SigridRoot.tsx` — la radice di ogni finestra: le parole, le icone e il movimento. Il movimento è la scelta
  della persona, tenuta da Sigrid (`useKeptMotion`, chiave `qamille:motion`, acceso finché non lo si spegne): si sceglie
  in Impostazioni → Colori e densità con `MotionChoice` (spento, un preset, i singoli movimenti sotto «Avanzate») e dalla
  palette dei comandi (`useMotionChoiceCommands` in `Commands.tsx`). Il movimento ridotto del sistema vince sempre.
- `src/ui/AttachmentViewer.tsx` — le pagine di un documento allegato: l'`AttachmentViewer` di Sigrid dentro il pannello
  (`presentation="inline"`), con zoom e rotazione suoi. Nel pannello riempie l'altezza che resta (`fill` di
  `AttachmentPreview`), salvo quando sopra ci sono più di quattro note, o anche una sola se lo zoom dell'app lascia alla
  finestra meno di 620 px; nella scheda dell'assistente, che scorre, è `bounded`. `AttachmentPreview` gli dà le pagine:
  le chiede al motore una alla volta quando entrano in vista, più nitide quando lo zoom allarga la colonna.
- `src/ui/Count.tsx` — il `Count` di Sigrid riesportato senza involucro: così una riga della barra laterale lo
  riconosce (`railIndicator`: il punto sul binario e il numero nel suggerimento della riga).
- `src/ui/motion.tsx` — **provvisorio**: finché ogni posto non usa `ListItem`, `Presence` e `Leaving` di Sigrid, le
  animazioni di Qamille sono disegnate ferme.
- `src/theme/compatto.ts` estende il preset Ashfall di Sigrid con il blu oceano, densità compatta e bordi dei campi strong.
  `npm run theme:css` genera `compatto.css` per il primo fotogramma. `tests/theme-css.mjs` controlla la corrispondenza col motore.
- `src/theme/look.ts` e `apply-look.ts` conservano le scelte di accento, tono e densità. Entrambe le finestre usano
  `applyThemePreset`, il carattere di sistema e le icone Omakase. I colori aggiuntivi di Qamille derivano dai token di Sigrid.
- `src/ui/LookSettings.tsx` compone Swatches, TonePresetChoice, DensityChoice e MotionChoice nelle impostazioni.
- `src/theme/qamille-tokens.css` — i soli token di Qamille che nessun aspetto cambia (livelli `--z-*`, qualche misura, la carta di una stampa).
  Non ridefinisce nulla di ciò che Sigrid possiede: colori, raggi, scala del testo, densità.
- `src/theme/base.css`, `tailwind.css`, `forced-colors.css` — la base degli elementi, l'ingresso di Tailwind con il tema di
  Sigrid, e le regole dei temi a contrasto di Windows (importate per ultime).

## Regole che i test fanno rispettare

- Fuori da `src/ui`, il markup passa dalle primitive: niente `<select>`, `<input type="checkbox">`, `role="tablist"` o
  `<dialog>` scritti a mano, né le classi `primary`, `secondary`, `icon-button`, `text-button`, `popover`, `side-panel`,
  `modal` (INV-002, INV-003: `tests/ui-usage.mjs`).
- `src/ui` non importa da `components/`, né da `App`, `main`, `reminder`, né da `@tauri-apps` (INV-001).
- I colori, i livelli, i raggi e le dimensioni del testo vengono dai token di Sigrid o da `qamille-tokens.css`, mai da
  letterali (`tests/style-tokens.mjs`).
- Il codice dell'app riconosce un controllo dal ruolo o da `data-slot`, mai dalle parti o dagli stati di una libreria.
- `npm run check:sigrid` esegue `own-class` in Verify e durante la build. Il controllo segnala il debito esistente
  elencato in `sigrid-legacy-style.json` e rifiuta nuove dichiarazioni di classi o nuovi fogli di stile.
