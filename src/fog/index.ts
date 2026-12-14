import { MODULE_ID } from '@/constants';
import { clearFog } from './clear';

async function confirmClear(): Promise<void> {
  if (!canvas.fog.tokenVision || !canvas.fog.fogExploration) {
    ui.notifications.warn(`${MODULE_ID}.fog.disabled`, { localize: true });
    return;
  }
  const confirmed = await foundry.applications.api.DialogV2.confirm({
    window: { title: `${MODULE_ID}.fog.title`, icon: 'fa-solid fa-cloud-sun' },
    content: `<p>${game.i18n.localize(`${MODULE_ID}.fog.confirm`)}</p>`,
  });
  if (confirmed) await clearFog();
}

export function extendResetTool(controls: typeof ui.controls.controls): void {
  const tool = controls.lighting?.tools.reset;
  if (!tool) return;
  const reset = tool.onChange;
  tool.onChange = (event, active) => {
    if ((event as MouseEvent | undefined)?.shiftKey) void confirmClear();
    else reset?.(event, active);
  };
  tool.toolclip?.items.push({ paragraph: `${MODULE_ID}.fog.toolclip` });
}

export function registerFog(): void {
  Hooks.on('getSceneControlButtons', extendResetTool);
}
