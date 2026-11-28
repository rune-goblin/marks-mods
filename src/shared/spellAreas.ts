import type { ActorPF2e, ItemPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { SPECS } from '@/walls/specs';

/**
 * Spells PF2e ships without the area their text describes, so their cards offer no placement
 * button. Until the system's data carries them, the world's copies get them written in.
 */
const MISSING_AREAS: Record<string, { type: 'burst' | 'line'; value: number }> = {
  'prismatic-sphere': { type: 'burst', value: 10 },
  ...Object.fromEntries(
    SPECS.filter((spec) => spec.placement === 'line').map((spec) => [spec.slug, { type: 'line' as const, value: spec.lengthFeet }]),
  ),
};

function missingArea(item: ItemPF2e): { type: 'burst' | 'line'; value: number } | null {
  if (!item.isOfType('spell') || item._source.system.area) return null;
  return MISSING_AREAS[item.slug ?? game.pf2e.system.sluggify(item.name)] ?? null;
}

function lacksArea(item: ItemPF2e): boolean {
  return !!missingArea(item);
}

function onPreCreateItem(item: ItemPF2e): void {
  const area = missingArea(item);
  if (area) item.updateSource({ system: { area } });
}

/** An actor imported with its spells, such as a bestiary NPC, creates them without preCreateItem. */
function onPreCreateActor(actor: ActorPF2e): void {
  if (!actor.items.some(lacksArea)) return;
  const items = actor.items.map((item) => {
    const source = item.toObject();
    const area = missingArea(item);
    return area ? foundry.utils.mergeObject(source, { system: { area } }) : source;
  });
  actor.updateSource({ items });
}

function actorsInWorld(): ActorPF2e[] {
  const actors = new Set<ActorPF2e>(game.actors);
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (token.actor && !token.actorLink) actors.add(token.actor as ActorPF2e);
    }
  }
  return [...actors];
}

/** Copies made before this module was active get the area once, on the GM's client. */
async function updateExisting(): Promise<void> {
  if (!game.users.activeGM?.isSelf) return;
  const updateOf = (item: ItemPF2e) => ({ _id: item.id, 'system.area': missingArea(item) });
  let count = 0;
  for (const actor of actorsInWorld()) {
    const spells = actor.itemTypes.spell.filter(lacksArea);
    if (!spells.length) continue;
    await actor.updateEmbeddedDocuments('Item', spells.map(updateOf));
    count += spells.length;
  }
  const items = (game.items.contents as ItemPF2e[]).filter(lacksArea);
  if (items.length) await Item.updateDocuments(items.map(updateOf));
  count += items.length;
  if (count) console.log(`${MODULE_ID} | gave ${count} spell(s) the area their text describes`);
}

export function registerSpellAreas(): void {
  Hooks.on('preCreateItem', onPreCreateItem);
  Hooks.on('preCreateActor', onPreCreateActor);
  Hooks.once('ready', () => void updateExisting());
}
