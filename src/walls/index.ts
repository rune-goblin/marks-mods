import type { ActorPF2e, SpellPF2e } from 'foundry-pf2e';
import { registerWallCanvas } from './canvas';
import { registerSight } from './sight';
import { placeSpellWall, registerWalls as registerWallDocuments } from './wall';

export { placeSpellWall };

export function placeWallOfForce(options: { spell?: SpellPF2e<ActorPF2e> | null } = {}): Promise<void> {
  return placeSpellWall('wall-of-force', options);
}

export function drawWallOfStone(options: { spell?: SpellPF2e<ActorPF2e> | null } = {}): Promise<void> {
  return placeSpellWall('wall-of-stone', options);
}

export function registerWalls(): void {
  registerWallDocuments();
  registerWallCanvas();
  Hooks.once('init', registerSight);
}
