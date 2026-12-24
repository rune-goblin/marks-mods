import { afterEach, beforeEach, expect, it, vi } from 'vitest';

interface Registration {
  default: unknown;
  onChange?: () => void;
}

const values = new Map<string, unknown>();
const registered = new Map<string, Registration>();
const hoverFade = { delay: 250, duration: 750 };

beforeEach(() => {
  vi.resetModules();
  values.clear();
  registered.clear();
  Object.assign(hoverFade, { delay: 250, duration: 750 });
  vi.stubGlobal('foundry', {
    data: { fields: { NumberField: class {} } },
    canvas: { primary: { PrimarySpriteMesh: class { updateTransform() {} } } },
  });
  vi.stubGlobal('Hooks', { on: vi.fn() });
  vi.stubGlobal('CONFIG', { Canvas: { hoverFade } });
  vi.stubGlobal('game', {
    settings: {
      register: (_module: string, key: string, data: Registration) => registered.set(key, data),
      get: (_module: string, key: string) => values.get(key) ?? registered.get(key)?.default,
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

it('fades after 125 ms over 350 ms by default', async () => {
  (await import('@/settings')).registerSettings();
  (await import('@/hoverFade')).registerHoverFade();
  expect(hoverFade).toEqual({ delay: 125, duration: 350 });
});

it('applies a changed setting without a reload', async () => {
  (await import('@/settings')).registerSettings();
  (await import('@/hoverFade')).registerHoverFade();
  values.set('hoverFadeDuration', 0);
  registered.get('hoverFadeDuration')!.onChange!();
  expect(hoverFade).toEqual({ delay: 125, duration: 0 });
});

it('leaves the timing to Foundry while the feature is off', async () => {
  (await import('@/settings')).registerSettings();
  registered.get('hoverFadeDelay')!.onChange!();
  expect(hoverFade).toEqual({ delay: 250, duration: 750 });
});

it('animates floors unless the checkbox is cleared', async () => {
  const { PrimarySpriteMesh } = (foundry as any).canvas.primary;
  (await import('@/settings')).registerSettings();
  (await import('@/hoverFade')).registerHoverFade();
  const mesh = new PrimarySpriteMesh();
  Object.assign(mesh, { occlusionMode: 2, elevation: 10, _occludedBySameElevationSurfaces: true, _occlusionState: { surface: 1 } });
  mesh.updateTransform();
  expect(mesh._occlusionState.surface).toBe(0);

  values.set('animateFloors', false);
  registered.get('animateFloors')!.onChange!();
  mesh._occlusionState.surface = 1;
  mesh.updateTransform();
  expect(mesh._occlusionState.surface).toBe(1);
});
