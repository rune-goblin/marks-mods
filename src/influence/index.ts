import type { ContextMenuEntry } from '@/ui/contextMenu';
import { registerInfluenceHelp } from '@/ui/InfluenceHelpApp';
import { openNewEncounter, registerInfluencePanel } from '@/ui/InfluencePanel';
import { t } from './i18n';
import { registerGuide } from './runtime';

// Scene navigation and the Scenes sidebar both fire this hook, each with its own id attribute.
function addSceneOption(_app: unknown, options: ContextMenuEntry[]): void {
  options.push({
    label: t('new'),
    icon: 'fa-solid fa-comments',
    visible: () => game.user.isGM,
    onClick: (_event, target) => {
      const scene = game.scenes.get(target.dataset.sceneId ?? target.dataset.entryId ?? '');
      if (scene) void openNewEncounter(scene);
    },
  });
}

export function registerInfluence(): void {
  Hooks.on('getSceneContextOptions', addSceneOption);
  registerInfluencePanel();
  registerInfluenceHelp();
  registerGuide();
}
