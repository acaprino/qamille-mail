// How to make Google recognise Qamille, once: Sigrid's Dialog, the five steps a numbered list in Sigrid's Prose (its
// links and scopes are plain written elements there), «Inserisci credenziali» the one solid action.
import { useState, type MouseEvent } from 'react';
import Button from '../ui/Button';
import Dialog from '../ui/Dialog';
import { Column } from '../ui/Layout';
import Note from '../ui/Note';
import Prose from '../ui/Prose';
import { openExternal } from '../lib/external-link';
import { tr } from '../lib/i18n';

/** What the sign-in asks for, all at once (`every_scope` in app/src/infrastructure/oauth.rs). */
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
  'https://www.googleapis.com/auth/contacts',
  'https://www.googleapis.com/auth/contacts.other.readonly',
];

export type GoogleSetupGuideProps = { close: () => void; configure: () => void };

export default function GoogleSetupGuide({ close, configure }: GoogleSetupGuideProps) {
  const [linkError, setLinkError] = useState('');

  function openLink(event: MouseEvent<HTMLAnchorElement>) {
    setLinkError('');
    return openExternal(event, setLinkError);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      width="lg"
      title={tr("Come attivare l'accesso Google", 'How to set up Google sign-in')}
      description={tr('Configurazione iniziale · circa 15 minuti', 'One-time setup · about 15 minutes')}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {tr('Chiudi', 'Close')}
          </Button>
          <Button variant="primary" onClick={configure}>
            {tr('Inserisci credenziali', 'Enter credentials')}
          </Button>
        </>
      }
    >
      <Column gap="lg">
        <Prose>
          <p>
            {tr(
              'Google deve riconoscere Qamille prima di consentire il collegamento. Chi prepara l’app esegue questi passaggi una sola volta; chi la usa accede con il proprio account Google.',
              'Google needs to recognize Qamille before allowing sign-in. The person setting up the app completes these steps once; users then sign in with their own Google account.',
            )}
          </p>
          <ol>
            <li>
              <strong>{tr('Crea il progetto Qamille', 'Create the Qamille project')}</strong>
              <p>
                {tr(
                  'Accedi alla console con il tuo account Google e crea un progetto chiamato Qamille. Selezionalo prima dei passaggi successivi.',
                  'Sign in to the console with your Google account and create a project named Qamille. Select it before continuing.',
                )}
              </p>
              <a
                href="https://console.cloud.google.com/projectcreate"
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => void openLink(event)}
              >
                {tr('Crea progetto su Google Cloud', 'Create a Google Cloud project')}
              </a>
            </li>
            <li>
              <strong>{tr('Abilita i servizi Google', 'Enable Google services')}</strong>
              <p>
                {tr(
                  'Apri Gmail API e premi Abilita. Fai lo stesso con Google Calendar API, per il calendario, e People API, per i contatti.',
                  'Open Gmail API and select Enable. Do the same with Google Calendar API, for your calendar, and People API, for your contacts.',
                )}
              </p>
              <p>
                <a
                  href="https://console.cloud.google.com/apis/library/gmail.googleapis.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => void openLink(event)}
                >
                  Gmail API
                </a>
                <a
                  href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => void openLink(event)}
                >
                  Google Calendar API
                </a>
                <a
                  href="https://console.cloud.google.com/apis/library/people.googleapis.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => void openLink(event)}
                >
                  People API
                </a>
              </p>
            </li>
            <li>
              <strong>{tr('Prepara la schermata di consenso', 'Set up the consent screen')}</strong>
              <p>
                {tr(
                  'In Google Auth Platform → Branding, premi Inizia e inserisci Qamille come nome, la tua email di assistenza e quella di contatto. Scegli il pubblico Esterno. In Pubblico → Utenti di test aggiungi l’indirizzo Google con cui accederai.',
                  'In Google Auth Platform → Branding, select Get started and enter Qamille as the name, your support email and contact email. Choose an External audience. Under Audience → Test users, add the Google address you will sign in with.',
                )}
              </p>
              <p>
                <a
                  href="https://console.cloud.google.com/auth/branding"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => void openLink(event)}
                >
                  Branding
                </a>
                <a
                  href="https://console.cloud.google.com/auth/audience"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => void openLink(event)}
                >
                  {tr('Pubblico e utenti di test', 'Audience and test users')}
                </a>
              </p>
            </li>
            <li>
              <strong>
                {tr(
                  'Aggiungi i permessi e crea il client desktop',
                  'Add permissions and create the desktop client',
                )}
              </strong>
              <p>
                {tr(
                  'In Accesso ai dati aggiungi gli ambiti qui sotto. Poi apri Client → Crea client e scegli App desktop, con nome Qamille. Per questo tipo di client non devi inserire un indirizzo di reindirizzamento.',
                  'Under Data Access, add the scopes below. Then open Clients → Create client and choose Desktop app, named Qamille. You do not need to enter a redirect address for this client type.',
                )}
              </p>
              <ul>
                {SCOPES.map((scope) => (
                  <li key={scope}>
                    <code>{scope}</code>
                  </li>
                ))}
              </ul>
              <p>
                <a
                  href="https://console.cloud.google.com/auth/scopes"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => void openLink(event)}
                >
                  {tr('Accesso ai dati', 'Data Access')}
                </a>
                <a
                  href="https://console.cloud.google.com/auth/clients"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => void openLink(event)}
                >
                  {tr('Crea client OAuth', 'Create OAuth client')}
                </a>
              </p>
            </li>
            <li>
              <strong>{tr('Collega Qamille', 'Connect Qamille')}</strong>
              <p>
                {tr(
                  'Copia l’ID client e il client secret mostrati da Google. Premi Inserisci credenziali qui sotto, incollali nei due campi e salva la configurazione. Infine premi Aggiungi account e scegli Google: email e password si inseriscono nella pagina di Google.',
                  'Copy the client ID and client secret shown by Google. Select Enter credentials below, paste them into the two fields and save the configuration. Finally select Add account and choose Google: enter your email and password on Google’s page.',
                )}
              </p>
            </li>
          </ol>
        </Prose>
        <Note tone="warning" title={tr('Accesso in modalità Testing', 'Access in Testing mode')} announce={false}>
          {tr(
            'In modalità Testing possono accedere solo gli utenti di test e il consenso per la posta scade dopo 7 giorni. Per distribuire l’app al pubblico occorre completare la verifica richiesta da Google.',
            'In Testing mode, only test users can sign in and mail authorization expires after 7 days. Public distribution requires completing Google’s verification process.',
          )}
        </Note>
        <Prose>
          <p>
            <a
              href="https://developers.google.com/identity/protocols/oauth2/native-app"
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => void openLink(event)}
            >
              {tr('Leggi la guida ufficiale Google', 'Read Google’s official guide')}
            </a>
          </p>
        </Prose>
        {linkError && <Note tone="error" title={linkError} />}
      </Column>
    </Dialog>
  );
}
