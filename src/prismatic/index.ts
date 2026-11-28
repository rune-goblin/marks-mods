import { PrismaticWallApp } from '@/ui/PrismaticWallApp';
import { registerCanvas } from './canvas';
import { registerCard } from './card';
import { registerSphereArea } from './sphereArea';
import { registerVisionWalls } from './walls';
import { placePrismaticSphere, placePrismaticWall, registerWallCreation } from './wall';

export { placePrismaticSphere, placePrismaticWall };

export function registerPrismatic(): void {
  registerWallCreation();
  registerCard();
  registerSphereArea();
  registerVisionWalls();
  registerCanvas((wall) => void PrismaticWallApp.open(wall));
}
