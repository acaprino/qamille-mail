// What a self-hosted Qamille server does for this computer, as Settings → Compute shows it: the
// function and whether it is ready, never the name or the size of what runs it. Pure, without the
// interface language, so it can be tested alone.
import type { LlmStatus, Text } from './assistant-server';

/** The part of a server's model that says how far it is; null: the server has none for that job. */
export type FunctionModel = { state: string; percent: number | null } | null;

export function functionState(model: FunctionModel): Text {
  if (model?.state === 'ready' || model?.state === 'loading') return { it: 'attiva', en: 'on' };
  if (model?.state !== 'downloading') return { it: 'non configurata', en: 'not set up' };
  if (model.percent === null) return { it: 'in preparazione', en: 'getting ready' };
  return { it: `in preparazione, ${model.percent}%`, en: `getting ready, ${model.percent}%` };
}

export type SearchModelStatus = {
  installed: boolean;
  reason: string | null;
  running: boolean;
  done_bytes: number;
  total_bytes: number;
  error: string | null;
};

/** What this device actually learnt about semantic search, independent of its saved indexes. */
export function semanticStatus(model: SearchModelStatus): Text {
  if (model.installed) return { it: 'Il server è pronto per la ricerca per significato', en: 'The server is ready for semantic search' };
  if (model.running) {
    const percent = model.total_bytes > 0 ? ` (${Math.min(100, Math.floor(100 * model.done_bytes / model.total_bytes))}%)` : '';
    return { it: `Il server sta scaricando il modello di ricerca${percent}`, en: `The server is downloading the search model${percent}` };
  }
  switch (model.reason) {
    case 'model_missing':
      return model.error
        ? { it: 'Il server non è riuscito a installare il modello di ricerca', en: 'The server could not install the search model' }
        : { it: 'Sul server manca il modello per la ricerca per significato', en: 'The semantic search model is missing on the server' };
    case 'no_search_model':
      return { it: 'Il server non indica un modello di ricerca', en: 'The server reports no search model' };
    case 'compute_invalid_answer':
      return { it: 'Il profilo di ricerca del server non è compatibile con questa versione di Qamille', en: 'The server’s search profile is incompatible with this version of Qamille' };
    case 'compute_unreachable':
      return { it: 'Qamille non riesce a raggiungere il server di ricerca', en: 'Qamille cannot reach the search server' };
    case 'unauthorized':
      return { it: 'Il server non riconosce questo dispositivo. Accedi di nuovo.', en: 'The server does not recognise this device. Sign in again.' };
    case 'compute_not_connected':
      return { it: 'La ricerca per significato richiede un collegamento al server', en: 'Semantic search requires a server connection' };
    case 'subscription_required':
      return { it: 'La ricerca per significato richiede un abbonamento attivo', en: 'Semantic search requires an active subscription' };
    case 'quota_exceeded':
      return { it: 'Hai esaurito la quota per la ricerca per significato', en: 'You have used your semantic search allowance' };
    case 'rate_limited':
      return { it: 'Il server ha chiesto di riprovare più tardi', en: 'The server asked Qamille to try again later' };
    default:
      return { it: 'Qamille non ha potuto verificare lo stato della ricerca per significato', en: 'Qamille could not check the status of semantic search' };
  }
}

/** Each coverage counts messages with searchable content, including partially readable mail. */
export function indexCoverage(count: number | null, total: number | null) {
  if (count == null) return { it: 'conteggio non disponibile', en: 'count unavailable', percent: null };
  if (total == null || total === 0) return { it: `${count} email`, en: `${count} messages`, percent: null };
  const percent = Math.floor(100 * count / total);
  return { it: `${count} di ${total} email (${percent}%)`, en: `${count} of ${total} messages (${percent}%)`, percent };
}

/** The assistant answers from a connected service too, which `/health` does not list: declared by the server is ready
 *  unless the model it names there is still on its way. */
export function assistantModel(status: LlmStatus | null, model: FunctionModel): FunctionModel {
  if (!status || status.kind === 'unavailable') return null;
  return model ?? { state: 'ready', percent: null };
}
