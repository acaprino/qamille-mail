/** Dragging messages from the list onto a composer, which attaches each one as `.eml`. */
export const MAIL_DRAG_TYPE = 'application/x-qamille-mail';

export function carriesMail(event: DragEvent): boolean {
  return !!event.dataTransfer && [...event.dataTransfer.types].includes(MAIL_DRAG_TYPE);
}

export function droppedMailIds(event: DragEvent): number[] {
  const raw = event.dataTransfer?.getData(MAIL_DRAG_TYPE);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? [...new Set(parsed.filter((id): id is number => Number.isSafeInteger(id) && id >= 0))]
      : [];
  } catch {
    return [];
  }
}
