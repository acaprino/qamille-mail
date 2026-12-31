// Keep repeated controls and their state. The same label can refer to different rows or dialogs.
// Inventory only: exercising each command and checking its effect is a separate playbook step.
const interactive = /^\s*- (button|checkbox|combobox|gridcell|link|listbox|menuitem(?:checkbox|radio)?|option|radio|searchbox|slider|spinbutton|switch|tab|textbox|treeitem)(?=\s|:|$)/;

// Runs in the sample preview. Inspect the centre without scrolling, focusing or clicking.
export function buttonsUnderNotices({ document, innerWidth, innerHeight } = window) {
  // Sigrid's notices, and the notices with «Annulla» that stand in the same corner (`UndoStack`).
  const notice = '[data-scope="toast"], .undo-notice';
  const covered = [];
  for (const button of document.querySelectorAll('button, [role="button"]')) {
    if (button.closest(`[inert], [aria-hidden="true"], [aria-disabled="true"], :disabled, ${notice}`)) continue;
    if (!button.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const box = button.getBoundingClientRect();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    if (!box.width || !box.height || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
    const hit = document.elementFromPoint(x, y);
    if (hit?.closest(notice)) {
      const name = button.getAttribute('aria-label') || button.innerText.trim() || '(senza nome)';
      covered.push(`${name} (${Math.round(x)}, ${Math.round(y)})`);
    }
  }
  return covered;
}

export function controlChecklist(label, snapshot, covered = []) {
  const rows = snapshot.split('\n').filter((line) => interactive.test(line));
  return [
    '## ' + label,
    '',
    ...covered.map((name) => '**Verifica subito** · Un avviso copre il centro di ' + name),
    ...rows.map((line, i) => {
      const control = line.trim().slice(2).replaceAll('`', 'ˋ');
      return `- [ ] ${i + 1}. \`${control}\` · puntatore ___ · tastiera ___ · effetto ___ · prova ___`;
    }),
    '',
  ].join('\n');
}
