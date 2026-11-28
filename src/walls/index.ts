import type { ActorPF2e, SpellPF2e } from 'foundry-pf2e';
import { SpellWallApp } from '@/ui/SpellWallApp';
import { WallTesterApp } from '@/ui/WallTesterApp';
import { registerWallCanvas } from './canvas';
import { registerWallCards } from './card';
import { registerSight } from './sight';
import { registerTriggers } from './triggers';
import { placeSpellWall, registerWalls as registerWallDocuments } from './wall';

export { placeSpellWall };

export function openWallTester(): Promise<WallTesterApp> {
  return WallTesterApp.open();
}

export function placeWallOfForce(options: { spell?: SpellPF2e<ActorPF2e> | null } = {}): Promise<void> {
  return placeSpellWall('wall-of-force', options);
}

export function drawWallOfStone(options: { spell?: SpellPF2e<ActorPF2e> | null } = {}): Promise<void> {
  return placeSpellWall('wall-of-stone', options);
}

export function registerWalls(): void {
  registerWallDocuments();
  registerWallCanvas();
  registerWallCards();
  registerTriggers((wall) => void SpellWallApp.open(wall));
  Hooks.once('init', registerSight);
}
