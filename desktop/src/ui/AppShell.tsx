// Sigrid's desktop frame, navigation and window controls.
import { ToolbarBrand } from '@acaprino/sigrid/layout';
export { AppShell, DrawerButton, TitleBar, ToolbarTab, ToolbarTabs, WindowControls as CaptionButtons, useAppShell } from '@acaprino/sigrid/layout';
export { useMedia } from '@acaprino/sigrid';

export function QamilleBrand() {
  return <ToolbarBrand name="Qamille" mark={<svg viewBox="38 38 524 524"><use href="/qamille.svg#signature" /></svg>} />;
}
