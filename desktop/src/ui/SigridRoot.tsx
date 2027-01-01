import type { ReactNode } from 'react';
import { IconProvider, MotionProvider, WORDS_BY_LANGUAGE, WordsProvider } from '@acaprino/sigrid';
import { applyKeptMotion, useKeptMotion } from '@acaprino/sigrid/assemblies';
import { FLUENT_ICONS } from '@acaprino/sigrid/icons-fluent';
import { language, useLanguage } from '../lib/i18n';

/** Where the person's choice of movement is kept (Sigrid's `useKeptMotion`): Qamille moves until they say otherwise. */
export const MOTION = { storageKey: 'qamille:motion', defaultEnabled: true } as const;

/** The kept movement on the page before React renders: for the entry file of each window. */
export const applyMotionChoice = () => void applyKeptMotion(MOTION);

/**
 * The root every Qamille window renders under: the words Sigrid's components say, in the interface language (Sigrid
 * speaks Italian and English by itself), the regional format for dates and numbers (the person's locale, kept apart
 * from the language as Qamille always did), Sigrid's motion as the person chose it in the settings (off, or a preset
 * with its movements; it still honours the system's reduced-motion setting), and every icon from the Fluent pack, which draws each one again for 16, 20, 24, 28 and 32px and has the mail actions
 * (reply, reply all, forward) as drawings of their own. It subscribes to the
 * language itself: it sits above `App`, whose own subscription does not reach it.
 */
export function SigridRoot({ children }: { children: ReactNode }) {
  const italian = useLanguage();
  const [motion] = useKeptMotion(MOTION);
  return (
    <IconProvider pack={FLUENT_ICONS}>
      <WordsProvider words={WORDS_BY_LANGUAGE[italian ? 'it' : 'en']} locale={language.locale}>
        <MotionProvider animated={motion.enabled} ease={motion.ease} pace={motion.pace} settings={motion.settings}>{children}</MotionProvider>
      </WordsProvider>
    </IconProvider>
  );
}
