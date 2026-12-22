import { useState } from 'react';
import Button from '../../ui/Button';
import Note from '../../ui/Note';
import { errorText } from '../../lib/api';
import { cancelGoogle } from '../../lib/google-sign-in';
import { tr } from '../../lib/i18n';

/** Shown while Google's permission page is open in the browser. Google may never answer: the wait can be stopped. */
export default function GoogleWait() {
  const [error, setError] = useState('');
  return (
    <Note
      title={tr('Attendo Google…', 'Waiting for Google…')}
      actions={
        <Button type="button" variant="secondary" onClick={() => void cancelGoogle().catch((e) => setError(errorText(e)))}>
          {tr('Interrompi l’attesa', 'Stop waiting')}
        </Button>
      }
    >
      {error || tr('Nella pagina aperta nel browser seleziona tutte le caselle.', 'Tick every box on the page opened in your browser.')}
    </Note>
  );
}
