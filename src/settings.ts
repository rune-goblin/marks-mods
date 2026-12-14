import { MODULE_ID } from './constants';

export const FEATURES = ['xp', 'barrage', 'counteract', 'glimpse', 'walls', 'sell', 'fog'] as const;
export type Feature = (typeof FEATURES)[number];

export const AWARD_XP_ON_COMBAT_END = 'awardXpOnCombatEnd';
export const SELL_PERCENT = 'sellPercent';

const { NumberField } = foundry.data.fields;

function featureKey(feature: Feature): string {
  return `feature${feature[0]!.toUpperCase()}${feature.slice(1)}`;
}

const FEATURE_OPTIONS: Partial<Record<Feature, () => void>> = {
  xp: () =>
    game.settings.register(MODULE_ID, AWARD_XP_ON_COMBAT_END, {
      name: `${MODULE_ID}.settings.${AWARD_XP_ON_COMBAT_END}.name`,
      hint: `${MODULE_ID}.settings.${AWARD_XP_ON_COMBAT_END}.hint`,
      scope: 'world',
      config: true,
      type: Boolean,
      default: true,
    }),
  sell: () =>
    game.settings.register(MODULE_ID, SELL_PERCENT, {
      name: `${MODULE_ID}.settings.${SELL_PERCENT}.name`,
      hint: `${MODULE_ID}.settings.${SELL_PERCENT}.hint`,
      scope: 'world',
      config: true,
      type: new NumberField({ required: true, nullable: false, min: 0, max: 100, step: 5 }),
      default: 50,
    }),
};

/** Call during `init`: each feature registers its hooks then, so the toggles must be readable first. */
export function registerSettings(): void {
  for (const feature of FEATURES) {
    game.settings.register(MODULE_ID, featureKey(feature), {
      name: `${MODULE_ID}.settings.features.${feature}.name`,
      hint: `${MODULE_ID}.settings.features.${feature}.hint`,
      scope: 'world',
      config: true,
      requiresReload: true,
      type: Boolean,
      default: true,
    });
    // Foundry lists settings in registration order, so each option lands under its feature.
    FEATURE_OPTIONS[feature]?.();
  }
}

export function featureEnabled(feature: Feature): boolean {
  return game.settings.get(MODULE_ID, featureKey(feature)) !== false;
}

export function awardXpOnCombatEnd(): boolean {
  return game.settings.get(MODULE_ID, AWARD_XP_ON_COMBAT_END) === true;
}

export function sellPercent(): number {
  const value = Number(game.settings.get(MODULE_ID, SELL_PERCENT));
  return Number.isFinite(value) ? value : 50;
}
