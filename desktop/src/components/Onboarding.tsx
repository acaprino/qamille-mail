// The sign-in screen of the Professional build (access wave 2, spec A8): a full-window screen with
// «Sign in to Qamille» and «Create account». The Professional app needs an account (owner,
// 2026-11-19): the screen shows at every start without a session and after signing out, and there
// is no way past it without signing in; an unreachable server offers «Retry». It tries the server
// by itself. The window has no frame, so the screen carries the window controls.
import { useEffect, useState } from 'react';
import { AppShell, QamilleBrand, TitleBar } from '../ui/AppShell';
import Button from '../ui/Button';
import { Card, Cluster, Column, Heading, Text } from '../ui/Layout';
import { Toolbar } from '../ui/Toolbar';
import { call, desktop } from '../lib/api';
import { tr } from '../lib/i18n';
import type { Probe } from '../lib/server-connect';
import type { AppEdition } from './ComputeSettings';
import ServerConnect from './server-connect/ServerConnect';
import WindowControls from './WindowControls';

export type OnboardingProps = {
  edition: AppEdition;
  consented: string[];
  onDone: () => void;
  onerror: (message: string) => void;
};

export default function Onboarding({ edition, consented, onDone, onerror }: OnboardingProps) {
  const [probe, setProbe] = useState<Probe | null>(null);
  const [signingIn, setSigningIn] = useState<'sign_in' | 'sign_up' | null>(null);
  // The card's title names the step: signing in, or creating the account (also when opened from the form).
  const [creating, setCreating] = useState(false);
  const server = edition.server ?? '';

  function tryServer() {
    setProbe(null);
    void call<Probe>('server_probe', { url: server })
      .then(setProbe)
      .catch(() => setProbe({ kind: 'unreachable' }));
  }
  useEffect(tryServer, [server]);
  async function finish() {
    try {
      await call('server_finish_onboarding');
    } finally {
      onDone();
    }
  }
  const found = probe?.kind === 'found';

  return (
    // Sigrid's frame, on its quiet ground: the window bar on top (the window has no frame of its own) and one card in a
    // column of reading width, the same width at every step (the choice, the consent, the form), so nothing jumps
    // sideways. The card stands in the middle of the window. The Cluster may wrap: a card taller than the window
    // starts at its top, and the frame, which keeps its height, scrolls (docs/aspetto-nativo.md rule 4).
    <AppShell
      desktop={desktop}
      ground="quiet"
      contentLabel={tr('Accesso', 'Sign in')}
      titleBar={
        desktop ? (
          <TitleBar dragProps={{ 'data-tauri-drag-region': '' }} windowControls={<WindowControls onerror={onerror} />}>
            <Toolbar aria-label="Qamille"><QamilleBrand /></Toolbar>
          </TitleBar>
        ) : undefined
      }
    >
      <Cluster fill justify="center">
        <Column width="prose" gap="lg" pad="xl">
          <Card as="section" aria-labelledby="onboarding-title" pad="xl" gap="lg">
            <Heading level={1} size="page" id="onboarding-title">
              {signingIn && creating ? tr('Crea il tuo account', 'Create your account') : tr('Accedi a Qamille', 'Sign in to Qamille')}
            </Heading>
            {!signingIn && (
              <>
                <Text as="p" variant="muted" role="status">
                  {probe === null
                    ? tr('Sto provando il server…', 'Trying the server…')
                    : found
                      ? tr('Il server è pronto.', 'The server is ready.')
                      : probe.kind === 'incompatible'
                        ? tr("Versione del server incompatibile: aggiorna l'app.", 'Incompatible server version: update the app.')
                        : tr('Il server non risponde.', 'The server does not answer.')}
                </Text>
                <Column gap="sm">
                  <Button variant="primary" disabled={!found} onClick={() => setSigningIn('sign_in')}>
                    {tr('Accedi', 'Sign in')}
                  </Button>
                  {found && probe.info.signup && (
                    <Button variant="secondary" onClick={() => setSigningIn('sign_up')}>
                      {tr('Crea account', 'Create account')}
                    </Button>
                  )}
                  {probe !== null && !found && (
                    <Button variant="secondary" onClick={tryServer}>
                      {tr('Riprova', 'Retry')}
                    </Button>
                  )}
                </Column>
              </>
            )}
            {signingIn && (
              <ServerConnect
                preset={server}
                consented={consented}
                defaultDeviceName={edition.default_device_name}
                signUp={signingIn === 'sign_up'}
                titled
                onCreatingChange={setCreating}
                onDone={() => void finish()}
                onCancel={() => setSigningIn(null)}
              />
            )}
          </Card>
        </Column>
      </Cluster>
    </AppShell>
  );
}
