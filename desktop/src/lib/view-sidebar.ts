// What the view in sight adds to the sidebar. The sidebar belongs to the whole app; the middle of it follows the
// place the person is in: the mail has its folders, the address book its books, the calendar its calendars, the
// settings their sections. A view cannot draw there itself (a row needs the sidebar around it: the rail, its tone), so
// it says what its rows are, as data, and the sidebar draws them with its own parts. `useViewSidebar` publishes the
// rows while the view is mounted and takes them away when it leaves.
import { useEffect } from 'react';
import { reactive } from './store';

export type SidebarEntry = {
  id: string;
  label: string;
  /** The whole name for a screen reader, where the heading of the group says a part of it. */
  name?: string;
  /** An icon by its name, or… */
  icon?: string;
  /** …a colour the person gave to the thing: an 8px dot (R10). */
  dot?: string;
  /** The row of where the person is: the tint and the bar. */
  active?: boolean;
  /** A row that switches something on and off (a calendar shown or hidden): its state, said to screen readers. */
  pressed?: boolean;
  count?: number;
  description?: string;
  onSelect: () => void;
};

export type SidebarSection = {
  id: string;
  label?: string;
  /** A class on the group, for the tests that look for a group by its role in the view. */
  className?: string;
  entries: SidebarEntry[];
};

export const viewSidebar = reactive({ sections: [] as SidebarSection[] });

/** Publishes the view's rows; `null` (the view has none, or cannot show them now) publishes nothing. */
export function useViewSidebar(sections: SidebarSection[] | null, present = true) {
  // Every render: the rows carry the view's state (which one is chosen, a count), so they follow it.
  useEffect(() => {
    if (present) viewSidebar.sections = sections ?? [];
  });
  useEffect(() => {
    if (present) return () => void (viewSidebar.sections = []);
  }, [present]);
}
