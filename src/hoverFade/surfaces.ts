// Foundry eases a roof under the pointer but switches a floor between levels on and off in one frame:
// it draws the floor's outline into a mask and hides the art inside it. The art's share of that mask
// can take any value from 0 to 1, so each floor gets an amount here that eases between the two.

export interface Surface {
  key: string;
  elevation: number;
}
interface OcclusionMask {
  readonly occludedSurfaces: ReadonlySet<Surface>;
  _updateOcclusionMask(): void;
}
interface OccludableMesh {
  occlusionMode: number;
  elevation: number;
  _occludedBySameElevationSurfaces: boolean;
  _occlusionState: { surface: number };
  updateTransform(): void;
}
interface Fade {
  surface: Surface;
  hidden: boolean;
  since: number;
  progress: number;
}

// The typedefs still hold v13's modes, before SURFACE.
const SURFACE_MODE = 2;

const fades = new Map<string, Fade>();
let lastTime = 0;
let enabled = false;

const timing = (): { delay: number; duration: number } =>
  (CONFIG.Canvas as unknown as { hoverFade: { delay: number; duration: number } }).hoverFade;

/** Moves every fade on to `now` and reports whether one ended, which leaves its outline to clear. */
export function stepFades(hidden: ReadonlySet<Surface>, now: number): boolean {
  const { delay, duration } = timing();
  const step = duration > 0 ? (now - lastTime) / duration : 1;
  lastTime = now;

  const seen = new Set<string>();
  for (const surface of hidden) {
    seen.add(surface.key);
    const fade = fades.get(surface.key);
    if (!fade) fades.set(surface.key, { surface, hidden: true, since: now, progress: 0 });
    else {
      fade.surface = surface;
      if (!fade.hidden) Object.assign(fade, { hidden: true, since: now });
    }
  }

  let ended = false;
  for (const [key, fade] of fades) {
    if (fade.hidden && !seen.has(key)) Object.assign(fade, { hidden: false, since: now });
    if (now - fade.since >= delay) fade.progress = Math.min(1, Math.max(0, fade.progress + (fade.hidden ? step : -step)));
    if (!fade.hidden && fade.progress === 0) {
      fades.delete(key);
      ended = true;
    }
  }
  return ended;
}

/** How far the floors have faded the art at `elevation`, from 0 (solid) to 1 (hidden). */
export function surfaceAmount(elevation: number, sameElevation: boolean): number {
  let progress = 0;
  for (const fade of fades.values()) {
    const { elevation: height } = fade.surface;
    if (sameElevation ? height <= elevation : height < elevation) progress = Math.max(progress, fade.progress);
  }
  return (1 - Math.cos(Math.PI * progress)) / 2;
}

/** A floor that is fading back in has to stay in the mask until it is solid, or it snaps back. */
export function keepFadingOutlines(mask: OcclusionMask): void {
  const update = mask._updateOcclusionMask;
  mask._updateOcclusionMask = function (this: OcclusionMask) {
    const surfaces = new Map([...fades].map(([key, fade]) => [key, fade.surface]));
    for (const surface of this.occludedSurfaces) surfaces.set(surface.key, surface);
    // Shadows the class's getter for this one call, so Foundry's sight and light keep the true set.
    Object.defineProperty(this, 'occludedSurfaces', { value: new Set(surfaces.values()), configurable: true });
    try {
      update.call(this);
    } finally {
      delete (this as { occludedSurfaces?: unknown }).occludedSurfaces;
    }
  };
}

export function resetFades(hidden: ReadonlySet<Surface>, now: number): void {
  fades.clear();
  lastTime = now;
  for (const surface of hidden) fades.set(surface.key, { surface, hidden: true, since: -Infinity, progress: 1 });
}

const occlusionMask = (): OcclusionMask => (canvas.masks as unknown as { occlusion: OcclusionMask }).occlusion;

/** While off, every hook here steps aside and Foundry switches floors itself. */
export function setSurfaceFades(on: boolean): void {
  if (enabled === on) return;
  enabled = on;
  fades.clear();
  if (typeof canvas === 'undefined' || !canvas.ready) return;
  if (on) resetFades(occlusionMask().occludedSurfaces, canvas.app!.ticker.lastTime);
  canvas.perception.update({ refreshOcclusionMask: true } as never);
}

export function registerSurfaceFades(): void {
  const prototype = foundry.canvas.primary.PrimarySpriteMesh.prototype as unknown as OccludableMesh;
  const updateTransform = prototype.updateTransform;
  // Foundry writes the snapped amount in updateTransform each frame, so the eased one goes in after it.
  prototype.updateTransform = function (this: OccludableMesh) {
    updateTransform.call(this);
    if (enabled && this.occlusionMode & SURFACE_MODE) {
      this._occlusionState.surface = surfaceAmount(this.elevation, this._occludedBySameElevationSurfaces);
    }
  };

  const patched = new WeakSet<object>();
  const tick = (): void => {
    if (!enabled || !canvas.ready) return;
    if (stepFades(occlusionMask().occludedSurfaces, canvas.app!.ticker.lastTime)) {
      canvas.perception.update({ refreshOcclusionMask: true } as never);
    }
  };
  let ticking = false;
  Hooks.on('canvasReady', () => {
    const mask = occlusionMask();
    if (!patched.has(mask)) {
      patched.add(mask);
      keepFadingOutlines(mask);
    }
    if (enabled) resetFades(mask.occludedSurfaces, canvas.app!.ticker.lastTime);
    if (!ticking) canvas.app!.ticker.add(tick);
    ticking = true;
  });
}
