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

/** The assistant answers from a connected service too, which `/health` does not list: declared by the server is ready
 *  unless the model it names there is still on its way. */
export function assistantModel(status: LlmStatus | null, model: FunctionModel): FunctionModel {
  if (!status || status.kind === 'unavailable') return null;
  return model ?? { state: 'ready', percent: null };
}
