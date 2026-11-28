import { mount } from 'svelte';
import { MODULE_ID } from '@/constants';
import type { SpellWall as Wall } from '@/walls/wall';
import SpellWall from './components/walls/SpellWall.svelte';
import { SvelteWindow } from './SvelteWindow';

export class SpellWallApp extends SvelteWindow {
  static override DEFAULT_OPTIONS = { id: `${MODULE_ID}-spell-wall-{id}`, classes: [MODULE_ID, `${MODULE_ID}-spell-wall`] };

  static #open = new Map<string, SpellWallApp>();

  readonly regionUuid: string;

  constructor(regionUuid: string) {
    super();
    this.regionUuid = regionUuid;
  }

  static async open(wall: Wall): Promise<SpellWallApp> {
    const uuid = wall.region.uuid ?? '';
    const existing = SpellWallApp.#open.get(uuid);
    if (existing) {
      existing.bringToFront();
      return existing;
    }
    const app = new SpellWallApp(uuid);
    SpellWallApp.#open.set(uuid, app);
    await app.render({ force: true });
    app.placeCentered(SpellWallApp.#open.size - 1);
    return app;
  }

  override close(options?: foundry.applications.ApplicationClosingOptions): Promise<this> {
    if (SpellWallApp.#open.get(this.regionUuid) === this) SpellWallApp.#open.delete(this.regionUuid);
    return super.close(options);
  }

  protected mountBody(target: HTMLElement): ReturnType<typeof mount> {
    return mount(SpellWall, { target, props: { app: this, regionUuid: this.regionUuid } });
  }
}
