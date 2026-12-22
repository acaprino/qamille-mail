import { useEffect, useRef } from 'react';

/** The unsaved edits a section of the settings keeps to itself, with its own save. */
export type SectionDraft = {
  /** Resolves to whether nothing is left to save. */
  save: () => Promise<boolean>;
  discard: () => void;
};

/** Tells the settings what the section holds unsaved, and `null` once it is clean or gone. */
export function useSectionDraft(dirty: boolean, draft: SectionDraft, report: (draft: SectionDraft | null) => void) {
  const latest = useRef({ draft, report });
  latest.current = { draft, report };
  useEffect(() => {
    if (!dirty) return;
    latest.current.report({
      save: () => latest.current.draft.save(),
      discard: () => latest.current.draft.discard(),
    });
    return () => latest.current.report(null);
  }, [dirty]);
}
