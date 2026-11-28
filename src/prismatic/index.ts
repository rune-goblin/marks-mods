import { PrismaticWallApp } from '@/ui/PrismaticWallApp';
import { registerCanvas } from './canvas';
import { registerCard } from './card';
import { visionWalls } from './walls';
import { placePrismaticSphere, placePrismaticWall, registerWallCreation } from './wall';

export { placePrismaticSphere, placePrismaticWall };

export function registerPrismatic(): void {
  registerWallCreation();
  registerCard();
  visionWalls.register();
  registerCanvas((wall) => void PrismaticWallApp.open(wall));
}
