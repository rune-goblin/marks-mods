import { registerForceCanvas } from './canvas';
import { registerForce as registerForceWall } from './force';

export { placeWallOfForce } from './force';

export function registerForce(): void {
  registerForceWall();
  registerForceCanvas();
}
