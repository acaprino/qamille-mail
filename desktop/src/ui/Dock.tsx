// The dock of panels the person lays out (groups of tabs to split, move, float and close), drawn by Sigrid's Dock
// (Dockview in Sigrid's look and words). The app imports it from here. The app writes its panels against the few
// calls it makes (`DockPanelApi`, `DockApi`): Dockview's own types come with Sigrid's copy, not with the app.
export { Dock, type DockTabParams } from '@acaprino/sigrid/dock';

/** What a panel does to itself. */
export type DockPanelApi = {
  close(): void;
  setActive(): void;
};
/** The props Sigrid's Dock gives a panel: what it was opened with, and its own calls. */
export type DockPanelProps<Params> = {
  params: Params;
  api: DockPanelApi;
};
/** What the app asks of the dock once it is ready. */
export type DockApi = {
  addPanel(options: {
    id: string;
    title: string;
    component: string;
    params?: Record<string, unknown>;
  }): unknown;
  getPanel(id: string): { api: DockPanelApi } | undefined;
};
