// Keep repeated controls and their state. The same label can refer to different rows or dialogs.
// Inventory only: exercising each command and checking its effect is a separate playbook step.
const interactive = /^\s*- (button|checkbox|combobox|gridcell|link|listbox|menuitem(?:checkbox|radio)?|option|radio|searchbox|slider|spinbutton|switch|tab|textbox|treeitem)(?=\s|:|$)/;

export function controlChecklist(label, snapshot) {
  const rows = snapshot.split('\n').filter((line) => interactive.test(line));
  return [
    '## ' + label,
    '',
    ...rows.map((line, i) => {
      const control = line.trim().slice(2).replaceAll('`', 'ˋ');
      return `- [ ] ${i + 1}. \`${control}\` · puntatore ___ · tastiera ___ · effetto ___ · prova ___`;
    }),
    '',
  ].join('\n');
}
