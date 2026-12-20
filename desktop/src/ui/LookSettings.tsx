// The look of Qamille as the person chooses it, drawn only with Sigrid's own look settings (`/assemblies`,
// LookSettings.tsx: a choice is a group of cards with a preview of what it does) and its swatches: the accent, the
// tone, the density and how the interface moves (Sigrid's MotionChoice, kept by Sigrid itself). Every choice takes effect at once: `onChange` gets the whole new look, and the app
// applies and keeps it (theme/apply-look.ts). Light, dark or the system's is the app's own setting, next to this.
import { COLORS, DENSITIES, tonePresetOf } from '@acaprino/sigrid';
import { Button } from '@acaprino/sigrid/primitives';
import { Swatches } from '@acaprino/sigrid/components';
import { ChoiceGroup, DensityChoice, MotionChoice, TonePresetChoice, useKeptMotion } from '@acaprino/sigrid/assemblies';
import { tr } from '../lib/i18n';
import { pickOf } from '../theme/apply-look';
import { type Look, type LookTone } from '../theme/look';
import { MOTION } from './SigridRoot';

export type LookSettingsProps = {
  look: Look;
  /** The scheme on the page now: the previews are drawn in it. */
  scheme: 'light' | 'dark';
  onChange: (look: Look) => void;
};

export default function LookSettings({ look, scheme, onChange }: LookSettingsProps) {
  const pick = pickOf(look, scheme);
  const [motion, changeMotion] = useKeptMotion(MOTION);
  const tones: Record<LookTone, { name: string; note: string }> = {
    calm: { name: tr('Tenue', 'Calm'), note: tr('Colori più spenti.', 'Quieter colours.') },
    balanced: { name: tr('Equilibrato', 'Balanced'), note: tr('Il predefinito.', 'The default.') },
    vivid: { name: tr('Vivace', 'Vivid'), note: tr('Colori più accesi.', 'Livelier colours.') },
  };
  return (
    <div className="flex flex-col gap-6" data-slot="look-settings">
      <ChoiceGroup label={tr('Colore di accento', 'Accent colour')} hint={tr('Il colore dei pulsanti principali, della selezione e di ciò che è attivo.', 'The colour of the main buttons, of the selection and of what is on.')}>
        <Swatches colors={COLORS} value={look.accent ?? ''} onChange={(accent) => onChange({ ...look, accent })} label={tr('Colore di accento', 'Accent colour')} />
        <div>
          <Button variant="outline" size="sm" disabled={look.accent === null} onClick={() => onChange({ ...look, accent: null })}>
            {tr('Blu oceano di Qamille', 'Qamille’s ocean blue')}
          </Button>
        </div>
      </ChoiceGroup>
      <TonePresetChoice
        theme={pick.theme}
        scheme={scheme}
        tone={pick.tone}
        onTone={(tone) => onChange({ ...look, tone: tonePresetOf(tone) })}
        text={{ label: tr('Tono', 'Tone'), hint: tr('Quanto sono vivi i colori.', 'How lively the colours are.'), presets: tones }}
      />
      <DensityChoice
        densities={DENSITIES}
        chosen={look.density}
        onDensity={(density) => onChange({ ...look, density: density.id })}
        text={{
          label: tr('Densità', 'Density'),
          hint: tr('Quanto sono alti i controlli e le righe.', 'How tall the controls and the rows are.'),
          densities: {
            compact: { name: tr('Compatta', 'Compact'), note: tr('Il predefinito.', 'The default.') },
            normal: { name: tr('Normale', 'Normal'), note: tr('Un po’ più d’aria.', 'A little more room.') },
            large: { name: tr('Ampia', 'Large'), note: tr('Controlli e righe più alti.', 'Taller controls and rows.') },
          },
        }}
      />
      {/* The words are Sigrid's, in the interface language: off, a preset, and each movement under «Advanced». */}
      <MotionChoice value={motion} onChange={changeMotion} />
    </div>
  );
}
