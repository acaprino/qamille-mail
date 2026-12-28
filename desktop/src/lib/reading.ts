import { createContext } from 'react';
import type { Settings } from './types';

/** The person's choices for reading a message (Settings › General › Reading), as `MessageHtml` needs them. */
export type ReadingChoices = Pick<Settings, 'block_remote_images' | 'strip_link_tracking'>;

/** What holds until the workspace is there: the choices that give the sender least. */
export const PROTECTED: ReadingChoices = { block_remote_images: true, strip_link_tracking: true };

export const Reading = createContext(PROTECTED);
