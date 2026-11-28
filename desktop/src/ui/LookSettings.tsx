// The look of Qamille as the person chooses it, drawn only with Sigrid's own look settings (`/assemblies`,
// LookSettings.tsx: a choice is a group of cards with a preview of what it does) and its swatches: the accent, the
// tone and the density. Every choice takes effect at once: `onChange` gets the whole new look, and the app
// applies and keeps it (theme/apply-look.ts). Light, dark or the system's is the app's own setting, next to this.
import { useId } from 'react';
import { COLORS } from '@acaprino/sigrid';
import { Button } from '@acaprino/sigrid/primitives';
import { Swatches } from '@acaprino/sigrid/components';
import { ChoiceCard, ChoiceCards, ChoiceGroup, ChoicePreview, DensityChoice, TonePreview } from '@acaprino/sigrid/assemblies';
import { tr } from '../lib/i18n';
import { QAMILLE_DENSITIES, densityOfLook, lookOfDensity, pickOf } from '../theme/apply-look';
import { LOOK_TONES, type Look, type LookTone } from '../theme/look';

export type LookSettingsProps = {
  look: Look;
  /** The scheme on the page now: the previews are drawn in it. */
  scheme: 'light' | 'dark';
  onChange: (look: Look) => void;
};

export default function LookSettings({ look, scheme, onChange }: LookSettingsProps) {
  const toneId = useId();
  const tones: Record<LookTone, { name: string; note: string }> = {
    calm: { name: tr('Tenue', 'Calm'), note: tr('Colori più spenti.', 'Quieter colours.') },
    balanced: { name: tr('Equilibrato', 'Balanced'), note: tr('Come Qamille è disegnato.', 'As Qamille is designed.') },
    vivid: { name: tr('Vivace', 'Vivid'), note: tr('Colori più accesi.', 'Livelier colours.') },
  };
  return (
    <div className="flex flex-col gap-6" data-slot="look-settings">
      <ChoiceGroup label={tr('Colore di accento', 'Accent colour')} hint={tr('Il colore dei pulsanti principali, della selezione e di ciò che è attivo.', 'The colour of the main buttons, of the selection and of what is on.')}>
        <Swatches colors={COLORS} value={look.accent ?? ''} onChange={(accent) => onChange({ ...look, accent })} label={tr('Colore di accento', 'Accent colour')} />
        <div>
          <Button variant="outline" size="sm" disabled={look.accent === null} onClick={() => onChange({ ...look, accent: null })}>
            {tr('Indaco di Qamille', 'Qamille’s indigo')}
          </Button>
        </div>
      </ChoiceGroup>
      <ChoiceGroup id={toneId} label={tr('Tono', 'Tone')} hint={tr('Quanto sono vivi i colori.', 'How lively the colours are.')}>
        <ChoiceCards labelledBy={toneId}>
          {LOOK_TONES.map((tone) => (
            <ChoiceCard
              key={tone}
              choice={look.tone === tone}
              name={tones[tone].name}
              note={tones[tone].note}
              onChoose={() => onChange({ ...look, tone })}
              preview={
                <ChoicePreview kind={`tone-${tone}`}>
                  <TonePreview pick={pickOf({ ...look, tone }, scheme)} />
                </ChoicePreview>
              }
            />
          ))}
        </ChoiceCards>
      </ChoiceGroup>
      <DensityChoice
        densities={QAMILLE_DENSITIES}
        chosen={densityOfLook(look.density).id}
        onDensity={(density) => onChange({ ...look, density: lookOfDensity(density) })}
        text={{
          label: tr('Densità', 'Density'),
          hint: tr('Quanto sono alti i controlli e le righe.', 'How tall the controls and the rows are.'),
          densities: {
            [QAMILLE_DENSITIES[0]!.id]: { name: tr('Compatta', 'Compact'), note: tr('Come Qamille è disegnato.', 'As Qamille is designed.') },
            normal: { name: tr('Normale', 'Normal'), note: tr('Un po’ più d’aria.', 'A little more room.') },
            large: { name: tr('Ampia', 'Large'), note: tr('Controlli e righe più alti.', 'Taller controls and rows.') },
          },
        }}
      />
    </div>
  );
}
