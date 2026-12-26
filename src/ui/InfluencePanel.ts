import { MODULE_ID } from '@/constants';
import { newEncounter, type InfluenceEncounter } from '@/influence/model';
import { changesEncounters, readEncounters } from '@/influence/store';
import ScenePanel from './components/influence/ScenePanel.svelte';
import { DockingPanel, registerDock } from './dock/DockingPanel';
import { DEFAULT_DOCK } from './dock/model';

const DOCK = 'influencePanelDock';

// A new panel replaces the old one for each draft and scene, so the choice of encounter outlives them.
const choices = new Map<string, string>();

interface PanelProps extends Record<string, unknown> {
  scene: Scene;
  draft?: InfluenceEncounter;
  choice?: string;
  onChoose: (id: string) => void;
  onAdd: () => void;
  onDraftClosed: () => void;
}

class InfluencePanel extends DockingPanel<PanelProps> {
  static override DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-influence`,
    classes: [MODULE_ID, `${MODULE_ID}-influence`],
  };

  protected readonly content = ScenePanel;
  protected readonly setting = DOCK;
  protected override readonly placement = { ...DEFAULT_DOCK, top: 160 };
  protected override readonly resizable = true;
  protected override readonly expanded: boolean;

  constructor(
    readonly scene: Scene,
    public draft?: InfluenceEncounter,
  ) {
    super();
    this.expanded = !!draft;
  }

  protected contentProps() {
    return {
      scene: this.scene,
      draft: this.draft,
      choice: choices.get(this.scene.id),
      onChoose: (id: string) => void choices.set(this.scene.id, id),
      onAdd: () => void openNewEncounter(this.scene),
      onDraftClosed: () => {
        this.draft = undefined;
        void sync();
      },
    };
  }
}

let panel: InfluencePanel | undefined;
let changes: Promise<void> = Promise.resolve();

const wants = (scene: Scene): boolean => readEncounters(scene).some(({ state }) => game.user.isGM || state.shown);

// Every panel shares one app id, so the old one must leave the DOM before the next renders.
async function replace(next?: InfluencePanel): Promise<void> {
  const old = panel;
  panel = next;
  await old?.close();
  await next?.render({ force: true });
}

const queue = (change: () => Promise<void>): Promise<void> => (changes = changes.catch(() => undefined).then(change));

/** The panel follows the viewed scene: a GM sees all its encounters, a player the ones the GM shows. */
function sync(): Promise<void> {
  return queue(async () => {
    const scene = canvas.ready ? canvas.scene : null;
    if (panel && panel.scene === scene && (panel.draft || wants(panel.scene))) return;
    const next = scene && wants(scene) ? new InfluencePanel(scene) : undefined;
    if (panel || next) await replace(next);
  });
}

export async function openNewEncounter(scene: Scene): Promise<void> {
  if (canvas.scene !== scene) await scene.view();
  await sync();
  await queue(() => replace(new InfluencePanel(scene, newEncounter(() => foundry.utils.randomID()))));
}

export function registerInfluencePanel(): void {
  registerDock(DOCK);
  Hooks.on('canvasReady', () => void sync());
  Hooks.on('updateScene', (scene: Scene, changed: object) => {
    if (scene === canvas.scene && changesEncounters(changed)) void sync();
  });
}
