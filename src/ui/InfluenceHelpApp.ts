import { mount } from 'svelte';
import { MODULE_ID } from '@/constants';
import { t } from '@/influence/i18n';
import Help from './components/influence/Help.svelte';
import { SvelteWindow } from './SvelteWindow';

const CHANNEL = `module.${MODULE_ID}`;
const SHOW = 'showInfluenceHelp';

class InfluenceHelpApp extends SvelteWindow {
  static override DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-influence-help`,
    classes: [MODULE_ID, `${MODULE_ID}-influence-help`],
  };

  protected mountBody(target: HTMLElement): ReturnType<typeof mount> {
    return mount(Help, { target, props: { app: this, onShare: game.user.isGM ? share : undefined } });
  }

  async open(): Promise<void> {
    await this.render({ force: true });
    this.placeCentered();
    this.bringToFront();
  }
}

let help: InfluenceHelpApp | undefined;

export function openInfluenceHelp(): void {
  if (help?.rendered) help.bringToFront();
  else void (help = new InfluenceHelpApp()).open();
}

// Opening a window on other clients is a passing signal with nothing to persist, so it rides the module socket.
function share(): void {
  game.socket.emit(CHANNEL, { type: SHOW });
  ui.notifications.info(t('help.shown'));
}

export function registerInfluenceHelp(): void {
  Hooks.once('ready', () => {
    game.socket.on(CHANNEL, (message: { type?: string } | null, senderId: string) => {
      if (message?.type === SHOW && game.users.get(senderId)?.isGM) openInfluenceHelp();
    });
  });
}
