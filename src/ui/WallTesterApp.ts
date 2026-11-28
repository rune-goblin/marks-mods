import { mount } from 'svelte';
import { MODULE_ID } from '@/constants';
import WallTester from './components/walls/WallTester.svelte';
import { SvelteWindow } from './SvelteWindow';

export class WallTesterApp extends SvelteWindow {
  static override DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-wall-tester`,
    classes: [MODULE_ID, `${MODULE_ID}-wall-tester`],
  };

  static #current?: WallTesterApp;

  static async open(): Promise<WallTesterApp> {
    const existing = WallTesterApp.#current;
    if (existing) {
      existing.bringToFront();
      return existing;
    }
    const app = new WallTesterApp();
    WallTesterApp.#current = app;
    await app.render({ force: true });
    app.placeCentered();
    return app;
  }

  override close(options?: foundry.applications.ApplicationClosingOptions): Promise<this> {
    if (WallTesterApp.#current === this) WallTesterApp.#current = undefined;
    return super.close(options);
  }

  protected mountBody(target: HTMLElement): ReturnType<typeof mount> {
    return mount(WallTester, { target, props: { app: this } });
  }
}
