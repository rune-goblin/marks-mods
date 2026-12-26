import type { ContextMenuEntry } from '@/ui/contextMenu';
import { registerInfluenceHelp } from '@/ui/InfluenceHelpApp';
import { openNewEncounter, registerInfluencePanel } from '@/ui/InfluencePanel';
import { t } from './i18n';
import { readEncounters } from './store';
import { registerGuide } from './runtime';

// Scene navigation and the Scenes sidebar both fire this hook, each with its own id attribute.
function addSceneOption(_app: unknown, options: ContextMenuEntry[]): void {
  const sceneOf = (target: HTMLElement) => game.scenes.get(target.dataset.sceneId ?? target.dataset.entryId ?? '');
  const option = (label: string, joins: boolean): ContextMenuEntry => ({
    label: t(label),
    icon: 'fa-solid fa-comments',
    visible: (target) => {
      const scene = sceneOf(target);
      return game.user.isGM && !!scene && readEncounters(scene).length > 0 === joins;
    },
    onClick: (_event, target) => {
      const scene = sceneOf(target);
      if (scene) void openNewEncounter(scene);
    },
  });
  options.push(option('create', false), option('add', true));
}

export function registerInfluence(): void {
  Hooks.on('getSceneContextOptions', addSceneOption);
  registerInfluencePanel();
  registerInfluenceHelp();
  registerGuide();
}
