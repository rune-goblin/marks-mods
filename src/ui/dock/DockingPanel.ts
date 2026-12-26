import type { ApplicationConfiguration } from 'foundry-pf2e/foundry/client/applications/_types.mjs';
import { mount, unmount, type Component } from 'svelte';
import { MODULE_ID } from '@/constants';
import DockingWindow from './DockingWindow.svelte';
import { DEFAULT_DOCK, parseDock, type DockState } from './model';

const { ApplicationV2 } = foundry.applications.api;

export function registerDock(setting: string): void {
  game.settings.register(MODULE_ID, setting, { name: setting, scope: 'client', config: false, type: Object, default: {} });
}

// A frameless window that drags by its grip, folds on double-click, and docks to a screen edge.
// Subclasses name the content component, its props and the client setting registered with registerDock().
// The docking window places itself, so Foundry's own positioning stays off.
export abstract class DockingPanel<P extends Record<string, unknown>> extends ApplicationV2 {
  static override DEFAULT_OPTIONS: DeepPartial<ApplicationConfiguration> = {
    window: { frame: false, positioned: false },
  };

  protected abstract readonly content: Component<P & { folded: boolean }>;
  protected abstract readonly setting: string;
  protected readonly placement: DockState = DEFAULT_DOCK;
  /** Opens the window expanded and off its edge, whatever the user last left it as. */
  protected readonly expanded: boolean = false;
  /** Lets the user drag the right edge. The content reads the width from --dock-width. */
  protected readonly resizable: boolean = false;
  protected abstract contentProps(): P;

  #component?: ReturnType<typeof mount>;
  #root?: HTMLElement;

  protected override async _renderHTML(): Promise<HTMLElement> {
    if (!this.#component) {
      const saved = parseDock(game.settings.get(MODULE_ID, this.setting), this.placement);
      this.#root = document.createElement('div');
      this.#component = mount(DockingWindow, {
        target: this.#root,
        props: {
          content: this.content as Component<Record<string, unknown> & { folded: boolean }>,
          props: this.contentProps(),
          resizable: this.resizable,
          initial: this.expanded ? { ...saved, edge: null, folded: false } : saved,
          onSave: (state: DockState) => void game.settings.set(MODULE_ID, this.setting, state),
        },
      });
    }
    return this.#root!;
  }

  protected override _replaceHTML(result: HTMLElement, content: HTMLElement): void {
    content.replaceChildren(result);
  }

  protected override async _preClose(): Promise<void> {
    if (this.#component) {
      void unmount(this.#component);
      this.#component = undefined;
      this.#root = undefined;
    }
  }
}
