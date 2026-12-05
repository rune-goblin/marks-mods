import { MODULE_ID } from '@/constants';

type Method = (...args: any[]) => any;

interface LibWrapper {
  register(packageId: string, target: string, fn: Method, type: 'WRAPPER' | 'MIXED' | 'OVERRIDE'): number;
}

/**
 * Wraps the method at `target` (a dotted path from the global scope), through libWrapper when it
 * is active so other modules wrapping the same method chain cleanly. `fn` may skip `wrapped`.
 */
export function wrapMixed<This, M extends Method>(
  target: string,
  fn: (this: This, wrapped: M, ...args: Parameters<M>) => ReturnType<M>,
): void {
  const libWrapper = (globalThis as { libWrapper?: LibWrapper }).libWrapper;
  if (libWrapper) {
    libWrapper.register(MODULE_ID, target, fn, 'MIXED');
    return;
  }

  const path = target.split('.');
  const key = path.pop()!;
  const owner = path.reduce<Record<string, unknown>>((node, part) => node[part] as Record<string, unknown>, globalThis as never);
  const original = owner[key] as M;
  owner[key] = function (this: This, ...args: Parameters<M>) {
    return fn.call(this, original.bind(this) as M, ...args);
  };
}
