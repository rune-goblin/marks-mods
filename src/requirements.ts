import { MODULE_ID } from './constants';

interface Requirer {
  title: string;
  active?: boolean;
  flags?: Record<string, unknown>;
}

/** The active modules whose manifest asks for a feature: `"flags": { "marks-mods": { "requires": ["influence"] } }`. */
export const requiredBy = (feature: string, modules: Iterable<Requirer>): string[] =>
  [...modules]
    .filter(({ active, flags }) => {
      const requires = (flags?.[MODULE_ID] as { requires?: unknown } | undefined)?.requires;
      return !!active && Array.isArray(requires) && requires.includes(feature);
    })
    .map(({ title }) => title);
