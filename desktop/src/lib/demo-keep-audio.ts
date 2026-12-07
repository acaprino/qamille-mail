// The browser preview's copy of Settings → Meetings «Keep the audio»: the preview store (preview.ts) sets it, the
// meetings preview (meetings.ts) reads it when it decides on a meeting's audio. A module of its own, so neither
// imports the other.
export const demoKeepAudio = { on: false };
