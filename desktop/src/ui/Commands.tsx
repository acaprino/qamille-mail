import { useMotionCommands } from '@acaprino/sigrid/assemblies';
import { MOTION } from './SigridRoot';

export { CommandPalette, CommandsProvider, useCommand, useCommandPalette } from '@acaprino/sigrid/assemblies';

/** «No motion» and Sigrid's presets in the palette, on the choice the settings keep. Call it once, inside `CommandsProvider`. */
export const useMotionChoiceCommands = () => useMotionCommands(MOTION);
