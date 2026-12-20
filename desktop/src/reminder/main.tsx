import { createRoot } from 'react-dom/client';
import { appearancePreference, resolvedAppearance, systemPrefersDark } from '../lib/appearance';
import { applyLook, savedLook } from '../theme/apply-look';
import { installBrowserGuards } from '../lib/browser-guards';
import { SigridRoot, applyMotionChoice } from '../ui/SigridRoot';
import Reminder from './Reminder';
import './reminder.css';

applyLook(document.documentElement, savedLook(), resolvedAppearance(appearancePreference(), systemPrefersDark()));
applyMotionChoice();
installBrowserGuards();
createRoot(document.getElementById('reminder')!).render(
  <SigridRoot>
    <Reminder />
  </SigridRoot>,
);
