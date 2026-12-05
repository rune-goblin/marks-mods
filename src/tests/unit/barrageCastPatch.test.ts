import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Barrage } from '@/barrage/barrage';

type Method = (...args: any[]) => any;

/** Models the libWrapper rule a MIXED wrapper must keep: `wrapped` is dead once the wrapper settles. */
function strictLibWrapper() {
  return {
    register(_packageId: string, target: string, fn: Method, type: string): number {
      expect(type).toBe('MIXED');
      const path = target.split('.');
      const key = path.pop()!;
      const owner = path.reduce<any>((node, part) => node[part], globalThis);
      const original = owner[key] as Method;
      owner[key] = function (this: unknown, ...args: unknown[]) {
        let live = true;
        const wrapped = (...inner: unknown[]) => {
          if (!live) throw new Error('LibWrapperInvalidWrapperChainError');
          return original.apply(this, inner);
        };
        const result = fn.call(this, wrapped, ...args);
        void Promise.resolve(result).finally(() => (live = false));
        return result;
      };
      return 1;
    },
  };
}

const castSpy = vi.fn(async (_spell: unknown, _options: unknown) => {});
const consumeSpy = vi.fn(async (_thisMany: number) => {});

// Fresh classes per test: each install patches their prototypes for good.
function documentClasses() {
  class SpellcastingEntry {
    cast(spell: unknown, options: unknown): Promise<void> {
      return castSpy(spell, options);
    }
  }
  class Consumable {
    constructor(props: Record<string, unknown>) {
      Object.assign(this, props);
    }
    consume(thisMany: number): Promise<void> {
      return consumeSpy(thisMany);
    }
  }
  return { spellcastingEntry: SpellcastingEntry, consumable: Consumable };
}

const actor = { uuid: 'Actor.caster' };
const forceBarrage = {
  slug: 'force-barrage',
  name: 'Force Barrage',
  img: 'fb.webp',
  rank: 1,
  actor,
  computeCastRank: (rank: number) => rank,
};

async function install(withLibWrapper: boolean) {
  vi.resetModules();
  const classes = documentClasses();
  vi.stubGlobal('libWrapper', withLibWrapper ? strictLibWrapper() : undefined);
  vi.stubGlobal('CONFIG', { PF2E: { Item: { documentClasses: classes } } });
  const opened: Barrage[] = [];
  const { installCastPatch } = await import('@/barrage/barrage');
  installCastPatch((barrage) => opened.push(barrage));
  return {
    opened,
    entry: new classes.spellcastingEntry(),
    item: (props: Record<string, unknown>) => new classes.consumable(props),
  };
}

const pointer = {} as PointerEvent;

beforeEach(() => {
  vi.useFakeTimers();
  castSpy.mockClear();
  consumeSpy.mockClear();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('game', {
    user: { targets: new Set() },
    pf2e: { system: { sluggify: (name: string) => name } },
    i18n: { localize: (key: string) => key, format: (key: string) => key },
  });
  vi.stubGlobal('ui', { notifications: { warn: vi.fn() } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([
  ['through libWrapper', true],
  ['without libWrapper', false],
])('Force Barrage cast patch %s', (_label, withLibWrapper) => {
  it('holds the cast until the window fires, then casts once', async () => {
    const { opened, entry } = await install(withLibWrapper);
    let settled = false;
    const cast = entry.cast(forceBarrage, {}).then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);

    expect(opened).toHaveLength(1);
    expect(castSpy).not.toHaveBeenCalled();
    expect(settled).toBe(false);

    const fired = opened[0]!.fire([], pointer);
    await vi.advanceTimersByTimeAsync(0);
    await expect(fired).resolves.toBe(false);
    expect(castSpy).toHaveBeenCalledTimes(1);
    expect(castSpy).toHaveBeenCalledWith(forceBarrage, {});

    opened[0]!.closed?.();
    await cast;
    expect(settled).toBe(true);
  });

  it('spends nothing when the window closes without firing', async () => {
    const { opened, entry } = await install(withLibWrapper);
    const cast = entry.cast(forceBarrage, {});
    await vi.advanceTimersByTimeAsync(0);
    opened[0]!.closed?.();
    await cast;
    expect(castSpy).not.toHaveBeenCalled();
  });

  it('passes other spells straight through', async () => {
    const { opened, entry } = await install(withLibWrapper);
    const other = { ...forceBarrage, slug: 'fireball' };
    await entry.cast(other, {});
    expect(opened).toHaveLength(0);
    expect(castSpy).toHaveBeenCalledWith(other, {});
  });

  it('consumes a Force Barrage scroll only when the window fires', async () => {
    const { opened, item } = await install(withLibWrapper);
    const scroll = item({
      actor,
      slug: 'scroll-of-force-barrage-rank-1',
      img: 'scroll.webp',
      system: { spell: {} },
      embeddedSpell: forceBarrage,
    });
    const consume = scroll.consume(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(consumeSpy).not.toHaveBeenCalled();

    const fired = opened[0]!.fire([], pointer);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(fired).resolves.toBe(false);
    expect(consumeSpy).toHaveBeenCalledWith(1);

    opened[0]!.closed?.();
    await consume;
  });
});
