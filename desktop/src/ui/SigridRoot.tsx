import type { ReactNode } from 'react';
import { IconProvider, MotionProvider, WORDS_BY_LANGUAGE, WordsProvider } from '@acaprino/sigrid';
import { DREAMDIVER_ICONS } from '@acaprino/sigrid/icons-dreamdiver';
import { language, useLanguage } from '../lib/i18n';

/**
 * The root every Qamille window renders under: the words Sigrid's components say, in the interface language (Sigrid
 * speaks Italian and English by itself), the regional format for dates and numbers (the person's locale, kept apart
 * from the language as Qamille always did), Sigrid's motion, which still honours the system's reduced-motion
 * setting, and every icon from Sigrid's Dreamdiver pack (the suite's choice, 2026-12-08). It subscribes to the
 * language itself: it sits above `App`, whose own subscription does not reach it.
 */
export function SigridRoot({ children }: { children: ReactNode }) {
  const italian = useLanguage();
  return (
    <IconProvider pack={DREAMDIVER_ICONS}>
      <WordsProvider words={WORDS_BY_LANGUAGE[italian ? 'it' : 'en']} locale={language.locale}>
        <MotionProvider animated ease="fluent" pace={0.9} settings={{ preset: 'calm' }}>{children}</MotionProvider>
      </WordsProvider>
    </IconProvider>
  );
}
