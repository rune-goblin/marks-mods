import type { ActorPF2e, ItemPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '@/constants';
import { KINDS, SPHERE_RADIUS_FEET } from './rules';

const AREA = { type: 'burst', value: SPHERE_RADIUS_FEET } as const;

/** PF2e's prismatic sphere has no area, so its card offers no placement button until it has one. */
function lacksArea(item: ItemPF2e): boolean {
  if (!item.isOfType('spell') || item._source.system.area) return false;
  return (item.slug ?? game.pf2e.system.sluggify(item.name)) === KINDS.sphere.slug;
}

function onPreCreateItem(item: ItemPF2e): void {
  if (lacksArea(item)) item.updateSource({ system: { area: AREA } });
}

/** An actor imported with its spells, such as a bestiary NPC, creates them without preCreateItem. */
function onPreCreateActor(actor: ActorPF2e): void {
  if (!actor.items.some(lacksArea)) return;
  const items = actor.items.map((item) => {
    const source = item.toObject();
    return lacksArea(item) ? foundry.utils.mergeObject(source, { system: { area: AREA } }) : source;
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
  const update = { 'system.area': AREA };
  let count = 0;
  for (const actor of actorsInWorld()) {
    const ids = actor.itemTypes.spell.filter(lacksArea).map((spell) => spell.id);
    if (!ids.length) continue;
    await actor.updateEmbeddedDocuments('Item', ids.map((_id) => ({ _id, ...update })));
    count += ids.length;
  }
  const items = (game.items.contents as ItemPF2e[]).filter(lacksArea);
  if (items.length) await Item.updateDocuments(items.map((item) => ({ _id: item.id, ...update })));
  count += items.length;
  if (count) console.log(`${MODULE_ID} | gave ${count} prismatic sphere spell(s) a 10-foot burst`);
}

export function registerSphereArea(): void {
  Hooks.on('preCreateItem', onPreCreateItem);
  Hooks.on('preCreateActor', onPreCreateActor);
  Hooks.once('ready', () => void updateExisting());
}
