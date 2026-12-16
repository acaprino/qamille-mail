// Settings → Compute → Subscription (spec «Vendita Professional», V6). Shown only when the
// server sells subscriptions. Payment and management happen on the processor's pages in the
// browser: this panel opens them and follows the payment by its session id. No card data, no
// price logic here: plans and state come from the server.
import { useEffect, useRef, useState } from 'react';
import { useFocusAfterStep } from '../lib/focus-after-step';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { ItemList, ItemRow } from '../ui/ItemList';
import { Cluster, Column, Heading, Text } from '../ui/Layout';
import Note from '../ui/Note';
import Progress from '../ui/Progress';
import { notify } from '../ui/Toaster';
import { call, errorText } from '../lib/api';
import { isItalian, tr } from '../lib/i18n';
import type { AccountInfo, BillingInfo, PlanInfo, Probe, Subscription } from '../lib/server-connect';
import { QUOTA_KEYS, biggerPlan, exhaustedKeys, exhausted, percent, quotaName, quotaPauseText, quotaResource, renewalText, usageText } from '../lib/subscription-usage';
import { probeText } from './server-connect/ServerConnect';

type BillingPage = { id: string; url: string; expires_at: string };
type CheckoutStatus = { id: string; status: 'open' | 'completed' | 'failed' | 'canceled' | 'expired'; plan_id: string | null };

/** How often the panel asks the server about a payment open in the browser. */
const POLL_MS = 2000;

function day(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(isItalian() ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function price(plan: PlanInfo): string {
  const amount = new Intl.NumberFormat(isItalian() ? 'it-IT' : 'en-GB', { style: 'currency', currency: plan.currency }).format(plan.price_cents / 100);
  return plan.interval === 'year' ? tr(`${amount} all'anno`, `${amount} a year`) : tr(`${amount} al mese`, `${amount} a month`);
}

export function subscriptionText(sub: Subscription | null): string {
  const plan = sub?.plan_name ?? tr('Abbonamento', 'Subscription');
  switch (sub?.status ?? 'none') {
    case 'trialing':
      return tr(`Prova gratuita fino al ${day(sub!.current_period_end)}.`, `Free trial until ${day(sub!.current_period_end)}.`);
    case 'active':
      if (sub!.cancel_at_period_end)
        return tr(`${plan}: attivo fino al ${day(sub!.current_period_end)}, non si rinnova.`, `${plan}: active until ${day(sub!.current_period_end)}, does not renew.`);
      return sub!.current_period_end
        ? tr(`${plan}: attivo, si rinnova il ${day(sub!.current_period_end)}.`, `${plan}: active, renews on ${day(sub!.current_period_end)}.`)
        : tr(`${plan}: attivo.`, `${plan}: active.`);
    case 'past_due':
      return tr(
        `${plan}: il rinnovo non è riuscito. Il servizio sul server (calcolo, assistente e sincronizzazione) resta aperto ancora qualche giorno: aggiorna il pagamento.`,
        `${plan}: the renewal failed. The service on the server (compute, assistant and synchronization) stays open for a few more days: update the payment.`,
      );
    case 'canceled':
      return tr('Abbonamento terminato.', 'Subscription ended.');
    case 'expired':
      return sub!.current_period_end
        ? tr(`Abbonamento scaduto il ${day(sub!.current_period_end)}.`, `Subscription expired on ${day(sub!.current_period_end)}.`)
        : tr('Abbonamento scaduto.', 'Subscription expired.');
    default:
      return tr('Nessun abbonamento.', 'No subscription.');
  }
}

export type SubscriptionPanelProps = {
  /** The session's server, asked for its plans. */
  url: string;
  account: AccountInfo;
  computeMode: 'server' | 'off';
  /** The account or the computation mode changed: the settings reload. */
  onChanged: () => Promise<void> | void;
};

export default function SubscriptionPanel({ url, account, computeMode, onChanged }: SubscriptionPanelProps) {
  const [billing, setBilling] = useState<BillingInfo | null>(null);
  const [waiting, setWaiting] = useState<BillingPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useFocusAfterStep(heading, waiting?.id ?? null);
  const live = useRef(true);
  const latest = useRef({ onChanged, computeMode });
  latest.current = { onChanged, computeMode };
  useEffect(() => () => void (live.current = false), []);
  // The plans come from the server's description: one that cannot be read is said, with «Riprova».
  const [plansError, setPlansError] = useState('');
  const [plansAttempt, setPlansAttempt] = useState(0);
  useEffect(() => {
    void call<Probe>('server_probe', { url })
      .then((probe) => {
        if (!live.current) return;
        if (probe.kind === 'found') setBilling(probe.info.billing ?? null);
        setPlansError(probe.kind === 'found' ? '' : probeText(probe));
      })
      .catch((e) => live.current && setPlansError(errorText(e)));
  }, [url, plansAttempt]);

  // A payment open in the browser: the server learns the outcome from the processor.
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    // A look that failed is said under the panel until a later one gets an answer.
    let lookFailed = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      void call<CheckoutStatus>('server_checkout_status', { id: waiting.id })
        .then(async (status) => {
          if (stopped || !live.current) return;
          if (lookFailed) {
            lookFailed = false;
            setError('');
          }
          if (status.status === 'open') return;
          stopped = true;
          setWaiting(null);
          if (status.status === 'completed') {
            try {
              if (latest.current.computeMode === 'off') await call('compute_set_mode', { mode: 'server' });
              notify(tr('Abbonamento attivo: il calcolo passa al server.', 'Subscription active: compute moves to the server.'));
            } catch (e) {
              // Paid all the same: only the switch failed, and the Compute choice above makes it.
              setError(
                tr(
                  `Abbonamento attivo, ma il calcolo non è passato al server (scegli «Un server Qamille» in Calcolo, qui sopra): ${errorText(e)}`,
                  `Subscription active, but compute did not move to the server (choose «A Qamille server» in Compute, above): ${errorText(e)}`,
                ),
              );
            }
          } else {
            setError(
              status.status === 'failed'
                ? tr('Il pagamento non è riuscito. Puoi riprovare.', 'The payment did not go through. You can try again.')
                : tr('Pagamento non completato.', 'Payment not completed.'),
            );
          }
          await latest.current.onChanged();
        })
        // No answer (no connection, the server down): said, and the next look tries again.
        .catch((e) => {
          if (stopped || !live.current) return;
          lookFailed = true;
          setError(
            tr(
              `Qamille non riesce a sapere com’è andato il pagamento: ${errorText(e)}`,
              `Qamille cannot learn how the payment went: ${errorText(e)}`,
            ),
          );
        })
        .finally(() => {
          if (!stopped && live.current) timer = setTimeout(check, POLL_MS);
        });
    };
    timer = setTimeout(check, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [waiting]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      if (live.current) setError(errorText(e));
    } finally {
      if (live.current) setBusy(false);
    }
  }

  if (!account.billing_enabled) return null;
  const sub = account.subscription;
  const status = sub?.status ?? 'none';
  const paying = (status === 'active' || status === 'past_due') && sub?.provider !== 'manual';
  const plans = billing?.plans ?? [];

  return (
    <Column as="section" gap="sm" aria-label={tr('Abbonamento', 'Subscription')}>
      {/* After a step (Subscribe, Stop waiting) a focus left on <body> comes back to this title (useFocusAfterStep). */}
      <Heading ref={heading} level={4} size="small" icon={<Icon name="tag" size={16} />}>
        {tr('Abbonamento', 'Subscription')}
      </Heading>
      {billing?.test_mode && (
        <Note tone="info" title={tr('Modalità di prova: pagamenti finti, nessun addebito.', 'Test mode: fake payments, no charge.')} />
      )}
      <Text as="p" data-subscription={status}>
        {subscriptionText(sub)}
      </Text>
      {sub?.usage && (
        <Column gap="sm">
          <Column as="ul" gap="sm" aria-label={tr('Consumo del mese', 'Usage this month')}>
            {QUOTA_KEYS.map((key) => {
              const meter = sub.usage![key];
              const name = quotaName(key);
              const text = usageText(key, meter);
              return (
                <Column as="li" key={key} gap="xs" data-quota={key} data-exhausted={exhausted(meter)}>
                  <Cluster justify="between" gap="sm">
                    <Text>{tr(name.it, name.en)}</Text>
                    <Text variant="muted">{tr(text.it, text.en)}</Text>
                  </Cluster>
                  <Progress value={percent(meter)} size="sm" aria-label={tr(`${name.it}: ${text.it}`, `${name.en}: ${text.en}`)} />
                </Column>
              );
            })}
          </Column>
          {(() => {
            const renewal = renewalText(sub.usage.renews_at);
            return (
              renewal && (
                <Text as="p" variant="muted">
                  {tr(renewal.it, renewal.en)}
                </Text>
              )
            );
          })()}
          {exhaustedKeys(sub.usage).map((key) => {
            const pause = quotaPauseText(quotaResource(key), sub.usage!.renews_at);
            return (
              <Text key={key} as="p" tone="warning" role="status" data-quota-paused={key}>
                {tr(pause.it, pause.en)}
              </Text>
            );
          })}
          {sub.manageable && exhaustedKeys(sub.usage).some((key) => biggerPlan(plans, key, sub.usage![key].limit)) && (
            <Cluster>
              <Button variant="secondary" disabled={busy} onClick={() => void run(async () => void (await call('server_open_billing_portal')))}>
                {tr('Passa a un piano più grande', 'Switch to a bigger plan')}
              </Button>
            </Cluster>
          )}
        </Column>
      )}
      {!sub?.entitled && (
        <Text as="p" variant="muted">
          {tr(
            "Senza abbonamento indicizzazione, ricerca per significato e trascrizione non girano. Restano la posta e la ricerca per parole.",
            'Without a subscription indexing, semantic search and transcription do not run. Mail and the search by words remain.',
          )}
        </Text>
      )}
      {!paying && plansError && !waiting && (
        <Note
          tone="error"
          title={tr('I piani non si leggono dal server', 'The plans cannot be read from the server')}
          actions={
            <Button variant="text" onClick={() => setPlansAttempt((attempt) => attempt + 1)}>
              {tr('Riprova', 'Try again')}
            </Button>
          }
        >
          {plansError}
        </Note>
      )}
      {!paying && plans.length > 0 && !waiting && (
        <ItemList aria-label={tr('Piani', 'Plans')}>
          {plans.map((plan) => (
            <ItemRow
              key={plan.id}
              plain
              title={plan.name}
              meta={price(plan)}
              actions={
                // Outline: the page's one solid action is «Save changes» (Sigrid R3).
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      setWaiting(await call<BillingPage>('server_start_checkout', { planId: plan.id }));
                    })
                  }
                >
                  {tr('Abbonati', 'Subscribe')}
                </Button>
              }
            />
          ))}
        </ItemList>
      )}
      {waiting && (
        <Column gap="xs">
          <Text as="p" role="status">
            {tr(
              'Completa il pagamento nella pagina che si è aperta nel browser: Qamille se ne accorge da solo.',
              'Complete the payment on the page that opened in the browser: Qamille notices by itself.',
            )}
          </Text>
          <Cluster>
            <Button
              variant="text"
              onClick={() => {
                setWaiting(null);
                // The wait is over, and so is what its looks could not learn.
                setError('');
              }}
            >
              {tr('Smetti di aspettare', 'Stop waiting')}
            </Button>
          </Cluster>
        </Column>
      )}
      {sub?.manageable && (
        <Cluster>
          <Button variant="secondary" disabled={busy} onClick={() => void run(async () => void (await call('server_open_billing_portal')))}>
            {tr('Gestisci abbonamento', 'Manage subscription')}
          </Button>
          <Button variant="text" disabled={busy} onClick={() => void run(async () => void (await onChanged()))}>
            {tr('Aggiorna', 'Refresh')}
          </Button>
        </Cluster>
      )}
      {error && <Note tone="error" title={error} />}
    </Column>
  );
}
