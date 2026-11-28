import { mount } from 'svelte';
import { MODULE_ID } from '@/constants';
import type { Wall } from '@/prismatic/wall';
import PrismaticWall from './components/prismatic/PrismaticWall.svelte';
import { SvelteWindow } from './SvelteWindow';

export class PrismaticWallApp extends SvelteWindow {
  static override DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-prismatic-{id}`,
    classes: [MODULE_ID, `${MODULE_ID}-prismatic`],
  };

  static #open = new Map<string, PrismaticWallApp>();

  readonly regionUuid: string;

  constructor(regionUuid: string) {
    super();
    this.regionUuid = regionUuid;
  }

  static async open(wall: Wall): Promise<PrismaticWallApp> {
    const uuid = wall.region.uuid ?? '';
    const existing = PrismaticWallApp.#open.get(uuid);
    if (existing) {
      existing.bringToFront();
      return existing;
    }
    const app = new PrismaticWallApp(uuid);
    PrismaticWallApp.#open.set(uuid, app);
    await app.render({ force: true });
    app.placeCentered(PrismaticWallApp.#open.size - 1);
    return app;
  }

  override close(options?: foundry.applications.ApplicationClosingOptions): Promise<this> {
    if (PrismaticWallApp.#open.get(this.regionUuid) === this) PrismaticWallApp.#open.delete(this.regionUuid);
    return super.close(options);
  }

  protected mountBody(target: HTMLElement): ReturnType<typeof mount> {
    return mount(PrismaticWall, { target, props: { app: this, regionUuid: this.regionUuid } });
  }
}
