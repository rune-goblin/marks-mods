import { registerStoneCanvas } from './canvas';
import { registerStone as registerStoneWall } from './stone';

export { drawWallOfStone } from './stone';

export function registerStone(): void {
  registerStoneWall();
  registerStoneCanvas();
}
