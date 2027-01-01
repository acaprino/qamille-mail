// The icon names Qamille has always used, each on the meaning Sigrid draws (its `ICON_NAMES`). The drawing is Sigrid's, in
// the pack in context (Omakase, chosen in `SigridRoot`); Qamille keeps no path of its own. A name that is not here draws `mail`, as the old
// primitive did. `tsc` checks that every target is one of Sigrid's `IconName`s.
import type { IconName } from '@acaprino/sigrid/primitives';

export const ICON_MAP = {
  threads: 'threads',
  'sidebar-close': 'sidebarClose',
  'sidebar-open': 'sidebarOpen',
  print: 'print',
  download: 'download',
  upload: 'upload',
  underline: 'underline',
  'list-ordered': 'listOrdered',
  quote: 'quote',
  undo: 'undo',
  redo: 'redo',
  inbox: 'inbox',
  mail: 'mail',
  check: 'check',
  minus: 'minus',
  task: 'tasks',
  clock: 'clock',
  history: 'history',
  edit: 'rename',
  send: 'send',
  archive: 'archive',
  trash: 'delete',
  calendar: 'date',
  contacts: 'contacts',
  mic: 'mic',
  spark: 'ai',
  settings: 'settings',
  device: 'device',
  key: 'key',
  shield: 'security',
  keyboard: 'keyboard',
  account: 'account',
  search: 'search',
  filter: 'filter',
  sort: 'sort',
  plus: 'plus',
  chevron: 'chevron',
  down: 'chevronDown',
  up: 'chevronUp',
  pin: 'pin',
  clip: 'attach',
  refresh: 'refresh',
  // Omakase has no drawing for reply, reply all or forward: Sigrid gives them its undo arrow, a double chevron and its
  // redo arrow, the closest the set has.
  reply: 'reply',
  // Waiting for an answer: Sigrid's hourglass (pause read as a media control).
  waiting: 'waiting',
  replyAll: 'replyAll',
  // A message sent on: Sigrid's reply arrow turned the other way (the plain right arrow read as «next»).
  forward: 'forward',
  arrow: 'moveRight',
  back: 'back',
  close: 'close',
  minimize: 'windowMinimize',
  'window-maximize': 'windowMaximize',
  'window-restore': 'windowRestore',
  moon: 'moon',
  sun: 'sun',
  more: 'more',
  tag: 'tag',
  link: 'link',
  bold: 'bold',
  italic: 'italic',
  list: 'bulletList',
  info: 'info',
  logout: 'signOut',
  copy: 'copy',
  pause: 'pause',
  play: 'play',
  stop: 'stop',
  video: 'video',
  alert: 'alert',
  bell: 'notifications',
  headphones: 'headphones',
} as const satisfies Record<string, IconName>;

export type QamilleIconName = keyof typeof ICON_MAP;

/** The meaning Sigrid draws for a name of Qamille's. */
export function sigridIcon(name: string): IconName {
  return Object.prototype.hasOwnProperty.call(ICON_MAP, name) ? ICON_MAP[name as QamilleIconName] : 'mail';
}
