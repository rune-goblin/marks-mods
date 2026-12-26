import { MODULE_ID } from '@/constants';

export const t = (key: string, data: Record<string, string | number> = {}): string =>
  game.i18n.format(`${MODULE_ID}.influence.${key}`, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])));
