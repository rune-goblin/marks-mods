import { animateFloors, HOVER_FADE_DELAY, HOVER_FADE_DURATION, hoverFadeMs, onHoverFadeChange } from '@/settings';
import { registerSurfaceFades, setSurfaceFades } from './surfaces';

export function applyHoverFade(): void {
  // The typedefs omit `hoverFade`.
  const { hoverFade } = CONFIG.Canvas as unknown as { hoverFade: { delay: number; duration: number } };
  hoverFade.delay = hoverFadeMs(HOVER_FADE_DELAY);
  hoverFade.duration = hoverFadeMs(HOVER_FADE_DURATION);
  setSurfaceFades(animateFloors());
}

export function registerHoverFade(): void {
  registerSurfaceFades();
  applyHoverFade();
  onHoverFadeChange(applyHoverFade);
}
