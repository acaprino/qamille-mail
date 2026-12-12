import type { ReactNode } from 'react';
import { IconProvider, MotionProvider, WORDS_BY_LANGUAGE, WordsProvider } from '@acaprino/sigrid';
import { LUCIDE_ICONS } from '@acaprino/sigrid/icons-lucide';
import { preset } from '../theme/apply-look';
import { language, useLanguage } from '../lib/i18n';

/**
 * The root every Qamille window renders under: the words Sigrid's components say, in the interface language (Sigrid
 * speaks Italian and English by itself), the regional format for dates and numbers (the person's locale, kept apart
 * from the language as Qamille always did), Sigrid's motion, which still honours the system's reduced-motion
 * setting, and every icon from Ashfall's Lucide pack. It subscribes to the
 * language itself: it sits above `App`, whose own subscription does not reach it.
 */
export function SigridRoot({ children }: { children: ReactNode }) {
  const italian = useLanguage();
  return (
    <IconProvider pack={LUCIDE_ICONS}>
      <WordsProvider words={WORDS_BY_LANGUAGE[italian ? 'it' : 'en']} locale={language.locale}>
        <MotionProvider animated ease={preset.motion.ease} pace={preset.motion.pace}>{children}</MotionProvider>
      </WordsProvider>
    </IconProvider>
  );
}
