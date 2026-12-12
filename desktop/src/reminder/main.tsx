import { createRoot } from 'react-dom/client';
import { appearancePreference, resolvedAppearance, systemPrefersDark } from '../lib/appearance';
import { applyLook, savedLook } from '../theme/apply-look';
import { installBrowserGuards } from '../lib/browser-guards';
import { SigridRoot } from '../ui/SigridRoot';
import Reminder from './Reminder';
import './reminder.css';

applyLook(document.documentElement, savedLook(), resolvedAppearance(appearancePreference(), systemPrefersDark()));
installBrowserGuards();
createRoot(document.getElementById('reminder')!).render(
  <SigridRoot>
    <Reminder />
  </SigridRoot>,
);
