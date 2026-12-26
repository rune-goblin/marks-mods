import { MODULE_ID } from './constants';
import { requiredBy } from './requirements';

export const FEATURES = ['xp', 'barrage', 'counteract', 'glimpse', 'walls', 'sell', 'fog', 'hoverFade', 'influence'] as const;
export type Feature = (typeof FEATURES)[number];

export const AWARD_XP_ON_COMBAT_END = 'awardXpOnCombatEnd';
export const SELL_PERCENT = 'sellPercent';
export const HOVER_FADE_DELAY = 'hoverFadeDelay';
export const HOVER_FADE_DURATION = 'hoverFadeDuration';
export const ANIMATE_FLOORS = 'animateFloors';

const HOVER_FADE_DEFAULTS = { [HOVER_FADE_DELAY]: 125, [HOVER_FADE_DURATION]: 350 } as const;
type HoverFadeKey = keyof typeof HOVER_FADE_DEFAULTS;

const { NumberField } = foundry.data.fields;

function featureKey(feature: Feature): string {
  return `feature${feature[0]!.toUpperCase()}${feature.slice(1)}`;
}

let hoverFadeChanged: (() => void) | undefined;

/** Stays unset while the feature is off, so editing its numbers leaves Foundry's own timing alone. */
export function onHoverFadeChange(callback: () => void): void {
  hoverFadeChanged = callback;
}

function registerHoverFadeMs(key: HoverFadeKey): void {
  game.settings.register(MODULE_ID, key, {
    name: `${MODULE_ID}.settings.${key}.name`,
    hint: `${MODULE_ID}.settings.${key}.hint`,
    scope: 'world',
    config: true,
    type: new NumberField({ required: true, nullable: false, integer: true, min: 0, max: 5000 }),
    default: HOVER_FADE_DEFAULTS[key],
    onChange: () => hoverFadeChanged?.(),
  });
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
  hoverFade: () => {
    registerHoverFadeMs(HOVER_FADE_DELAY);
    registerHoverFadeMs(HOVER_FADE_DURATION);
    game.settings.register(MODULE_ID, ANIMATE_FLOORS, {
      name: `${MODULE_ID}.settings.${ANIMATE_FLOORS}.name`,
      hint: `${MODULE_ID}.settings.${ANIMATE_FLOORS}.hint`,
      scope: 'world',
      config: true,
      type: Boolean,
      default: true,
      onChange: () => hoverFadeChanged?.(),
    });
  },
};

/** Call during `init`: each feature registers its hooks then, so the toggles must be readable first. */
export function registerSettings(): void {
  Hooks.on('renderSettingsConfig', lockRequiredFeatures);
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
  return game.settings.get(MODULE_ID, featureKey(feature)) !== false || requiredBy(feature, game.modules).length > 0;
}

// Foundry leaves a disabled field out of what it saves, so the GM's own choice returns once nothing requires the feature.
function lockRequiredFeatures(_app: unknown, html: HTMLElement): void {
  for (const feature of FEATURES) {
    const modules = requiredBy(feature, game.modules);
    const box = html.querySelector<HTMLInputElement>(`input[name="${MODULE_ID}.${featureKey(feature)}"]`);
    if (!box || !modules.length) continue;
    box.checked = true;
    box.disabled = true;
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = game.i18n.format(`${MODULE_ID}.settings.required`, { modules: modules.join(', ') });
    box.closest('.form-group')?.append(note);
  }
}

export function awardXpOnCombatEnd(): boolean {
  return game.settings.get(MODULE_ID, AWARD_XP_ON_COMBAT_END) === true;
}

export function sellPercent(): number {
  const value = Number(game.settings.get(MODULE_ID, SELL_PERCENT));
  return Number.isFinite(value) ? value : 50;
}

export function animateFloors(): boolean {
  return game.settings.get(MODULE_ID, ANIMATE_FLOORS) === true;
}

export function hoverFadeMs(key: HoverFadeKey): number {
  const value = Number(game.settings.get(MODULE_ID, key));
  return Number.isFinite(value) ? value : HOVER_FADE_DEFAULTS[key];
}
