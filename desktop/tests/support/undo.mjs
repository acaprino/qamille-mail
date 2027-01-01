// The notices of what can still be taken back, among Sigrid's: not the drawing of one on its way out. `text` is what the
// notice says. They stand in a pile: only the one in front can be pressed until the pile is open.
export const undoNotices = (page, text) => {
  const notices = page.locator('[data-toast-id^="undo:"]:not([inert])');
  return text === undefined ? notices : notices.filter({ hasText: text });
};
export const undoButton = (page, text) => undoNotices(page, text).getByRole('button', { name: /^(?:Undo|Annulla)$/ });
